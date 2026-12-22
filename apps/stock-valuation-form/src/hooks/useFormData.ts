import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { type FormData, type TableId, type TableProps, initialFormData } from '@/types/form';
import { useIndustryDataset } from '@/data/IndustryDataProvider';
import type { IndustryDataset, IndustryYearView } from '@/data/industryDataset';
import { rolloverFormData } from './rollover';
import { INDUSTRY_NUMBER_TARGETS, syncIndustryStamps } from '@/lib/industryYearAudit';
import { caseLabelsOf } from '@/features/cases/caseLabels';
import { exportFileName } from '@/lib/exportFileName';
import { replaceConfirmMessage } from '@/lib/replaceConfirm';
import { INTAKE_TABLE, confirmIntakeMarks, dropChangedIntakeMarks } from '@/lib/intake';

const STORAGE_KEY = 'stock-valuation-form-data';

const INDUSTRY_FIELD_LINKS: Readonly<Record<string, string>> = {
  f23: 'f22',
  f26: 'f25',
  f29: 'f28',
};

/** 課税時期（第1表の1）。年分の選択と株価の月の特定に使う。 */
const TAX_DATE_FIELDS = ['f14_g', 'f14_y', 'f14_m'] as const;

/** 業種目番号の欄 → その番号を選んだ年分を控える欄。 */
const STAMP_FIELDS: Readonly<Record<string, string>> = Object.fromEntries(
  INDUSTRY_NUMBER_TARGETS.map((target) => [`${target.table}.${target.field}`, target.stampField]),
);

function readerOf(data: FormData): TableProps['getField'] {
  return (table, field) => data[table]?.[field] ?? '';
}

/**
 * 業種目番号を選んだ年分の控え。番号は年分ごとに振り直されるので、あとで課税時期の
 * 年分と突き合わせられるように、選んだ時点の年分を番号と一緒に持っておく。
 */
function stampPatch(
  table: TableId,
  field: string,
  value: string,
  view: IndustryYearView,
): Record<string, string> {
  const stampField = STAMP_FIELDS[`${table}.${field}`];
  if (stampField === undefined) return {};
  return { [stampField]: value.trim() === '' ? '' : String(view.year?.gregorianYear ?? '') };
}

function industryYearView(data: FormData, industry: IndustryDataset): IndustryYearView {
  return industry.forTaxPeriod({
    era: data.table1_1.f14_g ?? '',
    eraYear: data.table1_1.f14_y ?? '',
    month: data.table1_1.f14_m ?? '',
  });
}

const SIMILAR_INDUSTRY_BLOCKS = {
  r1gyonum: {
    name: 'r1gyo', bYen: 'r1sB1', bSen: 'r1sB2', c: 'r1sC', d: 'r1sD',
    currentPrice: '㋷', previousPrice: '㋦', twoMonthsPreviousPrice: '㋸',
    previousYearAverage: '㋾', twoYearAverage: '㋻',
  },
  r2gyonum: {
    name: 'r2gyo', bYen: 'r2sB1', bSen: 'r2sB2', c: 'r2sC', d: 'r2sD',
    currentPrice: '㋕', previousPrice: '㋵', twoMonthsPreviousPrice: '㋟',
    previousYearAverage: '㋹', twoYearAverage: '㋞',
  },
};

type SimilarIndustryNumberField = keyof typeof SIMILAR_INDUSTRY_BLOCKS;

function linkSimilarIndustryBlock(
  table: Record<string, string>,
  numberField: SimilarIndustryNumberField,
  view: IndustryYearView,
): Record<string, string> {
  const block = SIMILAR_INDUSTRY_BLOCKS[numberField];
  const number = table[numberField] ?? '';
  const metrics = view.metricValues(number);

  return {
    ...table,
    [block.name]: view.displayNameOf(number),
    [block.bYen]: metrics.bYen,
    [block.bSen]: metrics.bSen,
    [block.c]: metrics.c,
    [block.d]: metrics.d,
    [block.currentPrice]: metrics.currentPrice,
    [block.previousPrice]: metrics.previousPrice,
    [block.twoMonthsPreviousPrice]: metrics.twoMonthsPreviousPrice,
    [block.previousYearAverage]: metrics.previousYearAverage,
    [block.twoYearAverage]: metrics.twoYearAverage,
  };
}

function linkAllSimilarIndustryBlocks(
  table: Record<string, string>,
  view: IndustryYearView,
): Record<string, string> {
  return (Object.keys(SIMILAR_INDUSTRY_BLOCKS) as SimilarIndustryNumberField[])
    .reduce((linked, numberField) => (
      linkSimilarIndustryBlock(linked, numberField, view)
    ), table);
}

const COMPANY_NAME_FIELDS: ReadonlyArray<readonly [TableId, string]> = [
  ['table1_1', 'f12'],
  ['table1_2', 'company'],
  ['table2', 'company'],
  ['table3', 'company'],
  ['table4', 'company'],
  ['table4_1', 'company'],
  ['table4_2', 'company'],
  ['table5', 'company'],
  ['table6', 'company'],
  ['table7', 'company'],
  ['table7_1', 'company'],
  ['table7_2', 'company'],
  ['table7_3', 'company'],
  ['table8', 'company'],
];

const TREASURY_SHARE_FIELDS: ReadonlyArray<readonly [TableId, string]> = [
  ['table1_1', 'f63'],
  ['table3', '⑮'],
  ['table4', '③'],
  ['table6', '⑬'],
  ['table1_1', 'treasury_shares'],
];

const CAPITAL_AMOUNT_FIELDS: ReadonlyArray<readonly [TableId, string]> = [
  ['table4', '①'],
  ['table3', '⑬'],
  ['table6', '⑪'],
  ['table4', 'n52'],
];

const ISSUED_SHARE_FIELDS: ReadonlyArray<readonly [TableId, string]> = [
  ['table1_1', '⑤'],
  ['table3', '⑭'],
  ['table6', '⑫'],
  ['table4', '②'],
];

const CURRENT_DIVIDEND_FIELDS: ReadonlyArray<readonly [TableId, string]> = [
  ['table4', 'f28'],
  ['table3', 'f55'],
  ['table6', 'f61'],
];

const CURRENT_EXTRAORDINARY_DIVIDEND_FIELDS: ReadonlyArray<readonly [TableId, string]> = [
  ['table4', 'f29'],
  ['table3', 'f56'],
  ['table6', 'f62'],
];

const PREVIOUS_DIVIDEND_FIELDS: ReadonlyArray<readonly [TableId, string]> = [
  ['table4', 'f32'],
  ['table3', 'f59'],
  ['table6', 'f66'],
];

const PREVIOUS_EXTRAORDINARY_DIVIDEND_FIELDS: ReadonlyArray<readonly [TableId, string]> = [
  ['table4', 'f33'],
  ['table3', 'f60'],
  ['table6', 'f67'],
];

const LINKED_FIELD_GROUPS: ReadonlyArray<ReadonlyArray<readonly [TableId, string]>> = [
  COMPANY_NAME_FIELDS,
  TREASURY_SHARE_FIELDS,
  CAPITAL_AMOUNT_FIELDS,
  ISSUED_SHARE_FIELDS,
  CURRENT_DIVIDEND_FIELDS,
  CURRENT_EXTRAORDINARY_DIVIDEND_FIELDS,
  PREVIOUS_DIVIDEND_FIELDS,
  PREVIOUS_EXTRAORDINARY_DIVIDEND_FIELDS,
];

/**
 * 転記先の欄（他表への自動転記で値が入る欄）。各グループの先頭を入力元とみなす。
 * 会社名のように全表へ写る欄があるため、これを除かないと1箇所の入力で全表が「入力済み」になる。
 */
export const MIRRORED_FIELDS: Readonly<Partial<Record<TableId, ReadonlySet<string>>>> = (() => {
  const map: Partial<Record<TableId, Set<string>>> = {};
  for (const group of LINKED_FIELD_GROUPS) {
    for (const [table, field] of group.slice(1)) {
      (map[table] ??= new Set<string>()).add(field);
    }
  }
  return map;
})();

function linkedFieldGroup(table: TableId, field: string) {
  return LINKED_FIELD_GROUPS.find((group) =>
    group.some(([targetTable, targetField]) => targetTable === table && targetField === field),
  );
}

/**
 * 欄を1つ直す（人の編集の唯一の入口）。
 *
 * 外部ツールが入れた欄を人が直したら、取込の控え（自動入力の印）を落とす。
 * 連動して変わった欄の印も一緒に落ちる。
 */
export function updateFormField(
  data: FormData,
  table: TableId,
  field: string,
  value: string,
  industry: IndustryDataset,
): FormData {
  return dropChangedIntakeMarks(data, applyFieldUpdate(data, table, field, value, industry));
}

function applyFieldUpdate(
  data: FormData,
  table: TableId,
  field: string,
  value: string,
  industry: IndustryDataset,
): FormData {
  if (table === 'table1_2' && field === 'j_yakuin') {
    return {
      ...data,
      table1_2: {
        ...data.table1_2,
        [field]: value,
        ...(value === 'yes' ? { j_chushin_self: '', j_chushin_other: '' } : {}),
      },
    };
  }

  if (table === 'table1_2' && field === 'j_chushin_self') {
    return {
      ...data,
      table1_2: {
        ...data.table1_2,
        [field]: value,
        ...(value === 'yes' ? { j_chushin_other: '' } : {}),
      },
    };
  }

  const linkedIndustryField = table === 'table1_1' ? INDUSTRY_FIELD_LINKS[field] : undefined;
  if (linkedIndustryField) {
    const view = industryYearView(data, industry);
    return {
      ...data,
      table1_1: {
        ...data.table1_1,
        [field]: value,
        [linkedIndustryField]: view.categoryOf(value)?.name ?? '',
        ...stampPatch('table1_1', field, value, view),
      },
    };
  }

  if (table === 'table4' && field in SIMILAR_INDUSTRY_BLOCKS) {
    const numberField = field as SimilarIndustryNumberField;
    const view = industryYearView(data, industry);
    const changedTable = {
      ...data.table4,
      [field]: value,
      ...stampPatch('table4', field, value, view),
    };
    return {
      ...data,
      table4: linkSimilarIndustryBlock(changedTable, numberField, view),
    };
  }

  // 課税時期が変わると参照する年分と株価の月がずれる（業種目番号も年分ごとに振り直される）ので、
  // 第1表の1の業種目名・第4表の類似業種欄をまとめて引き直す。
  if (table === 'table1_1' && (TAX_DATE_FIELDS as readonly string[]).includes(field)) {
    return normalizeIndustryFields(
      { ...data, table1_1: { ...data.table1_1, [field]: value } },
      industry,
    );
  }

  const group = linkedFieldGroup(table, field);
  if (!group) {
    return {
      ...data,
      [table]: { ...data[table], [field]: value },
    };
  }

  return group.reduce<FormData>((next, [targetTable, targetField]) => ({
    ...next,
    [targetTable]: { ...next[targetTable], [targetField]: value },
  }), data);
}

function normalizeLinkedFields(data: FormData): FormData {
  return LINKED_FIELD_GROUPS.reduce<FormData>((next, group) => {
    const value = group
      .map(([table, field]) => next[table]?.[field] ?? '')
      .find((candidate) => candidate !== '') ?? '';

    return group.reduce<FormData>((linked, [table, field]) => ({
      ...linked,
      [table]: { ...linked[table], [field]: value },
    }), next);
  }, data);
}

function normalizeIndustryFields(data: FormData, industry: IndustryDataset): FormData {
  const view = industryYearView(data, industry);

  const normalizedTable = Object.entries(INDUSTRY_FIELD_LINKS).reduce<Record<string, string>>(
    (table, [numberField, contentField]) => {
      const number = table[numberField] ?? '';
      return {
        ...table,
        [contentField]: view.categoryOf(number)?.name ?? '',
      };
    },
    data.table1_1,
  );

  const normalizedTable4 = linkAllSimilarIndustryBlocks(data.table4, view);

  return applyIndustryStamps(
    { ...data, table1_1: normalizedTable, table4: normalizedTable4 },
    industry,
  );
}

/**
 * 番号の控えを整える。業種目が変わっていない欄は控えを当年分へ進め、変わっている欄だけ
 * 前の年分のまま残す。残ったぶんが「業種目の確認」として画面に出る。
 */
function applyIndustryStamps(data: FormData, industry: IndustryDataset): FormData {
  const updates = syncIndustryStamps(readerOf(data), industry);
  if (updates.length === 0) return data;

  return updates.reduce<FormData>((next, { target, stamp }) => ({
    ...next,
    [target.table]: { ...next[target.table], [target.stampField]: stamp },
  }), data);
}

/** 旧様式（令和6年版）→令和8年様式の第1表の1のフィールド移行（①発行済株式→⑤、④議決権総数→⑥） */
function migrateTable1_1R8(data: FormData): FormData {
  const t = data.table1_1;
  if (!t || (t['①'] === undefined && t['④'] === undefined)) return data;
  const { ['①']: oldIssued, ['④']: oldTotalVotes, ...rest } = t;
  return {
    ...data,
    table1_1: {
      ...rest,
      ...(oldIssued && !rest['⑤'] ? { '⑤': oldIssued } : {}),
      ...(oldTotalVotes && !rest['⑥'] ? { '⑥': oldTotalVotes } : {}),
    },
  };
}

/**
 * 足りない表・欄を骨格（initialFormData）で埋める。
 *
 * サーバは表や欄の名前を検査せずに保存する（様式の改訂でサーバを直さずに済むように。
 * server/cases.ts）ので、画面以外が書いた案件（MCP サーバ）や古い版の JSON には表がまるごと
 * 無いことがある。全部の表が揃っている前提の処理（rolloverFormData の順送りなど）へ
 * 渡す前には必ずここを通すこと。
 */
export function completeFormData(data: FormData): FormData {
  const filled = Object.keys(initialFormData).reduce<FormData>((next, table) => ({
    ...next,
    [table]: { ...initialFormData[table as TableId], ...(data[table as TableId] ?? {}) },
  }), initialFormData);
  // 様式の表ではない取込の控えは骨格に無いので、別に持ち越す
  const intake = data[INTAKE_TABLE];
  return intake === undefined ? filled : { ...filled, [INTAKE_TABLE]: intake };
}

export function normalizeFormData(data: FormData, industry: IndustryDataset): FormData {
  return normalizeIndustryFields(
    normalizeLinkedFields(migrateTable1_1R8(completeFormData(data))),
    industry,
  );
}

/**
 * UI状態（_*）を除いて1つでも入力があるか。
 *
 * 表そのものが `_` 始まり（取込の控え `_intake`）のものも数えない ── 控えだけが
 * 残っている状態を「入力あり」と見ると、空の案件が勝手に作られる。
 */
export function hasAnyInput(data: FormData): boolean {
  return Object.entries(data).some(([tableId, table]) =>
    !tableId.startsWith('_')
    && Object.entries(table).some(([k, v]) => !k.startsWith('_') && String(v).trim() !== ''),
  );
}

/** 読み込んだJSONがこの明細書のデータらしいか（別アプリのJSONで現データを消さないための検査） */
function looksLikeFormData(value: unknown): value is FormData {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const tables = Object.keys(initialFormData).filter((table) => {
    const entry = record[table];
    return typeof entry === 'object' && entry !== null && !Array.isArray(entry);
  });
  // 表が1つも無いものは別物とみなす（旧バージョンで表が少ない可能性があるので全一致は求めない）
  return tables.length > 0;
}

/**
 * JSONファイルを読み、この明細書のデータか検査して返す。
 * 現在の帳票への読込（importJson）と、案件の新規作成の両方から使う。
 */
export function readFormDataFile(file: File): Promise<FormData> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました。'));
    reader.onload = (e) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(e.target?.result as string);
      } catch {
        reject(new Error('ファイルの読み込みに失敗しました。'));
        return;
      }
      if (!looksLikeFormData(parsed)) {
        reject(new Error('この明細書のデータファイルではないようです。読み込みを中止しました。'));
        return;
      }
      resolve(parsed);
    };
    reader.readAsText(file);
  });
}

function loadFromStorage(industry: IndustryDataset): FormData {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      return normalizeFormData(JSON.parse(saved) as FormData, industry);
    }
  } catch {
    // ignore parse errors
  }
  return initialFormData;
}

export function useFormData() {
  const industry = useIndustryDataset();
  const [formData, setFormData] = useState<FormData>(() => loadFromStorage(industry));
  // 自動保存した時刻。ヘッダの表示用で、初回マウント時の保存は「変更」ではないので記録しない
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(formData));
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    setSavedAt(new Date());
  }, [formData]);

  const updateField = useCallback(
    (table: TableId, field: string, value: string) => {
      setFormData((prev) => updateFormField(prev, table, field, value, industry));
    },
    [industry],
  );

  const getField = useCallback(
    (table: TableId, field: string): string => {
      return formData[table][field] ?? '';
    },
    [formData],
  );

  const exportJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(formData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    // 名前に出すのは会社名。どの欄が会社名かは caseLabels が持っている（ここで書き写さない）。
    // 打つ前に落とした控えもあるので、空なら中身の名前に落とす。
    a.download = exportFileName(caseLabelsOf(readerOf(formData)).companyName || '入力データ', 'json');
    a.click();
    URL.revokeObjectURL(url);
  }, [formData]);

  /** @param caseTitle 開いている案件の名前（案件に入っていなければ null）。確認文に出す */
  const resetAll = useCallback((caseTitle: string | null) => {
    // 翌事業年度更新と同じく、取り消せない操作の前に現在のデータをJSONで自動保存する
    const empty = !hasAnyInput(formData);
    if (!window.confirm(replaceConfirmMessage('reset', caseTitle, !empty))) return;
    if (!empty) exportJson();
    setFormData(initialFormData);
    localStorage.removeItem(STORAGE_KEY);
    setSavedAt(null);
  }, [exportJson, formData]);

  const importJson = useCallback((file: File, caseTitle: string | null) => {
    void readFormDataFile(file).then(
      (data) => {
        // 入力済みのデータを黙って消さない。破棄する前に現在のデータをJSONで自動保存する。
        // 案件を開いていれば、入力が空でも保存済みの案件が置き換わるので確かめる
        const hasInput = hasAnyInput(formData);
        if ((hasInput || caseTitle !== null) && !window.confirm(replaceConfirmMessage('import', caseTitle, hasInput))) return;
        if (hasInput) exportJson();
        setFormData(normalizeFormData(data, industry));
      },
      (cause: unknown) => alert(cause instanceof Error ? cause.message : String(cause)),
    );
  }, [exportJson, formData, industry]);

  /**
   * 取込の控えを「確認済み」にする（人が目で見て合っていたとき）。
   * 印は消えるが出典は残す ── あとで「これはどの資料から入れたのか」を辿れるように。
   */
  const confirmIntake = useCallback((keys: readonly string[]) => {
    setFormData((prev) => confirmIntakeMarks(prev, keys));
  }, []);

  /** 帳票の中身をまるごと入れ替え、画面に入った内容を返す（案件を開く・白紙の案件を作る）。 */
  const replaceAll = useCallback((data: FormData): FormData => {
    const next = normalizeFormData(data, industry);
    setFormData(next);
    return next;
  }, [industry]);

  /**
   * 翌事業年度更新。
   *
   * `adoptNext` が渡されていれば順送り後の内容をそちらへ渡す（翌事業年度の案件を新しく作り、
   * いまの内容は前年分の案件としてそのまま残す経路）。順送りは第５表の金額や類似業種の株価を
   * クリアするので、同じ案件を上書きすると仕上がった前年の評価がどこにも残らない。
   *
   * 渡されていないのは案件に紐づいていないときだけ。残す先が無いので、その場で書き換える前に
   * JSONで手元に控える（従来の挙動）。
   */
  const rolloverToNextYear = useCallback((adoptNext?: (next: FormData) => void) => {
    const keepsPrevious = adoptNext !== undefined;
    const message = [
      '翌事業年度への更新を行います。',
      '',
      ...(keepsPrevious
        ? [
            '・いまの内容は前年分の案件としてそのまま残します',
            '・課税時期・直前期（自/至）の年を1年進めた案件を新しく作ります',
          ]
        : ['・課税時期・直前期（自/至）の年を1年進めます']),
      '・直前期の数値を直前々期へ順送りし、直前期欄を空欄にします',
      '　（第４表の配当/利益/純資産、第７表の受取配当金等）',
      '・第５表の金額、会社規模判定の数値、価額修正・株式に関する権利、',
      '　類似業種の株価をクリアします（業種目番号・科目は維持）',
      '・会社名・株主構成などの基本情報は維持します',
      '',
      keepsPrevious
        ? 'よろしいですか？'
        : '実行前に現在のデータをJSONファイルとして自動保存します。よろしいですか？',
    ].join('\n');
    if (!window.confirm(message)) return;

    const next = normalizeFormData(rolloverFormData(formData), industry);
    if (adoptNext !== undefined) {
      adoptNext(next);
      return;
    }
    exportJson();
    setFormData(next);
  }, [exportJson, formData, industry]);

  /** Table-scoped selector — stable reference per table while that table's data is unchanged */
  const tableData = useMemo(() => formData, [formData]);

  return { formData, tableData, savedAt, updateField, getField, confirmIntake, resetAll, exportJson, importJson, replaceAll, rolloverToNextYear };
}
