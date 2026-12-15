// 取引の取込（Django: 取込ウィザードの parse_files / commit_wizard と、直接入力 direct_input）
//
// Django 版との違い:
// - 直接入力の読めない金額は 0 円で登録せず、行番号つきで弾く。残高の空欄は 0 円ではなく「残高なし」
// - 日付が無いのに他の欄が埋まっている行は、黙って捨てずに弾く（何も入っていない行だけ読み飛ばす）
// - 1ファイルの大きさに上限（10MB）を置く。Django 版はメモリ上の扱いだけが 10MB で、上限は無かった

import type { PrismaClient } from '@prisma/client';
import { UNCATEGORIZED } from '../lib/categories.js';
import { accountIdentity } from '../lib/accountIdentity.js';
import { buildExistingIndex } from '../lib/dedup.js';
import { StatementImportError } from '../lib/import/errors.js';
import { buildPreview, type CommitAccount, type CommitRow, type PreviewFile } from '../lib/wizard.js';
import { toDateString } from '../json.js';
import { isRecord, optionalText, parseAmountValue, parseDateValue, type Parsed } from '../input.js';
import { decideCategories } from '../lib/import/csvCategory.js';
import type { ImportReview } from '../lib/import/summary.js';
import { checkWizardDuplicates, commitRows, commitWizard, importCategories, type ImportRow, type WizardFile } from '../services/imports.js';
import { getClassifierSettings } from '../services/settings.js';
import { contentDisposition } from '../lib/exportFileName.js';
import { currentOcrPrompt, getAiPromptHistory, getOcrPromptHistory, ocrExcelTemplate, saveAiPromptVersion, saveOcrPromptVersion } from '../services/ocrPrompt.js';
import { fail, ok, readBody, type CaseRouter } from './common.js';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

// 摘要の列は varchar(255)、分類は varchar(100)
const MAX_DESCRIPTION = 255;
const MAX_CATEGORY = 100;

const okValue = <T>(value: T): Parsed<T> => ({ ok: true, value });
const failValue = (error: string): Parsed<never> => ({ ok: false, error });

function parseDescription(value: unknown): Parsed<string | null> {
  if (value === undefined || value === null) return okValue(null);
  const s = String(value);
  return s.length > MAX_DESCRIPTION ? failValue(`摘要は${MAX_DESCRIPTION}文字以内にしてください`) : okValue(s);
}

// 1行分の日付・摘要・金額。日付は必須
function parseRow(v: Record<string, unknown>): Parsed<CommitRow> {
  const date = parseDateValue(v.date);
  if (!date.ok) return date;
  if (!date.value) return failValue('日付を入力してください');
  const description = parseDescription(v.description);
  if (!description.ok) return description;
  const amountOut = parseAmountValue(v.amountOut, '出金額', 0);
  if (!amountOut.ok) return amountOut;
  const amountIn = parseAmountValue(v.amountIn, '入金額', 0);
  if (!amountIn.ok) return amountIn;
  const balance = parseAmountValue(v.balance, '残高', null);
  if (!balance.ok) return balance;
  return okValue({
    date: toDateString(date.value)!,
    description: description.value,
    amountOut: amountOut.value,
    amountIn: amountIn.value,
    balance: balance.value,
    ...optionalFields(v),
  });
}

// 分類・メモ・付箋（依頼24）。どれも任意で、おかしな値は無いものとして扱う（取込を止めない）。
// 分類名が使えるかは登録のときに設定と照らす（知らない名前は自動分類へ）
type OptionalFields = Pick<CommitRow, 'category' | 'memo' | 'flagged' | 'categorySource' | 'aiCategory'>;
const CATEGORY_SOURCES: ReadonlySet<unknown> = new Set(['csv', 'manual', 'remap']);

function optionalFields(v: Record<string, unknown>): OptionalFields {
  const out: OptionalFields = {};
  const original = optionalText(v.aiCategory);
  if (original && original.length <= MAX_CATEGORY) out.aiCategory = original;
  const category = typeof v.category === 'string' ? v.category.trim() : '';
  if (category && category.length <= MAX_CATEGORY) {
    out.category = category;
    // 分類の出どころ（依頼25・取込の結果の内訳だけに使う）。分類の無い行には付けない
    if (CATEGORY_SOURCES.has(v.categorySource)) out.categorySource = v.categorySource as OptionalFields['categorySource'];
  }
  const memo = typeof v.memo === 'string' ? v.memo.trim() : '';
  if (memo) out.memo = memo;
  if (v.flagged === true) out.flagged = true;
  return out;
}

const ACCOUNT_KEYS = ['bankName', 'branchName', 'accountType', 'accountNumber'] as const;

function parseWizardFiles(value: unknown): Parsed<WizardFile[]> {
  if (!Array.isArray(value)) return failValue('インポートデータがありません');
  const files: WizardFile[] = [];
  for (const [i, f] of value.entries()) {
    if (!isRecord(f) || !Array.isArray(f.rows)) return failValue(`ファイル${i + 1}: データが正しくありません`);
    const acc = isRecord(f.account) ? f.account : {};
    const account = Object.fromEntries(ACCOUNT_KEYS.map((k) => [k, optionalText(acc[k]) ?? ''])) as CommitAccount;
    const rows: CommitRow[] = [];
    for (const [j, r] of f.rows.entries()) {
      const row = isRecord(r) ? parseRow(r) : failValue('データが正しくありません');
      if (!row.ok) return failValue(`ファイル${i + 1} 行${j + 1}: ${row.error}`);
      rows.push(row.value);
    }
    // 繰越の残高（依頼26）。取込の結果の数え方にだけ使うので、おかしな値は黙って無視する
    const opening = f.openingBalance;
    const openingBalance = typeof opening === 'number' && Number.isSafeInteger(opening) ? opening : null;
    files.push({ account, rows, openingBalance });
  }
  return files.some((f) => f.rows.length > 0) ? okValue(files) : failValue('インポートデータがありません');
}

// 手順3の確認の数（依頼26）。画面が数えて送る。無い・おかしいときは結果に出さない
const REVIEW_KEYS = ['skippedRows', 'problemFixed', 'problemAccepted', 'problemRemoved'] as const;
function parseReview(value: unknown): ImportReview | undefined {
  if (!isRecord(value)) return undefined;
  const counts = REVIEW_KEYS.map((k) => value[k]);
  if (!counts.every((n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0)) return undefined;
  return Object.fromEntries(REVIEW_KEYS.map((k, i) => [k, counts[i]])) as ImportReview;
}

const DIRECT_KEYS = ['date', 'description', 'amountOut', 'amountIn', 'balance', ...ACCOUNT_KEYS] as const;

// 直接入力の行。何も入っていない行は読み飛ばす
function parseDirectRows(value: unknown): Parsed<ImportRow[]> {
  if (!Array.isArray(value)) return okValue([]);
  const rows: ImportRow[] = [];
  for (const [i, r] of value.entries()) {
    if (!isRecord(r) || DIRECT_KEYS.every((k) => optionalText(r[k]) === null)) continue;
    const row = parseRow(r);
    if (!row.ok) return failValue(`行${i + 1}: ${row.error}`);
    rows.push({
      ...row.value,
      bankName: optionalText(r.bankName),
      branchName: optionalText(r.branchName),
      accountType: optionalText(r.accountType),
      accountNumber: optionalText(r.accountNumber),
    });
  }
  return okValue(rows);
}

// 送られてきたファイル。Django と同じ file_0, file_1, … と、まとめて送る files の両方を受ける
function uploadedFiles(body: Record<string, unknown>): File[] {
  const numbered = Object.keys(body)
    .map((k) => /^file_(\d+)$/.exec(k))
    .filter((m): m is RegExpExecArray => m !== null)
    .sort((a, b) => Number(a[1]) - Number(b[1]))
    .map((m) => body[m[0]]);
  const listed = Array.isArray(body.files) ? body.files : body.files === undefined ? [] : [body.files];
  return [...numbered, ...listed].flat().filter((f): f is File => f instanceof File);
}

// 口座ごとの取込済みの取引の期間（依頼27。手順3で元号の無い日付に元号を当てるときの候補の目印）
type ExistingForPeriod = { date: Date | null; account: { bankName: string; branchName: string; accountNumber: string } | null };
export function accountPeriodsOf(existing: readonly ExistingForPeriod[]) {
  const periods = new Map<string, { bankName: string; branchName: string; accountNumber: string; from: string; to: string }>();
  for (const t of existing) {
    const date = toDateString(t.date);
    if (!date || !t.account) continue;
    const key = accountIdentity(t.account);
    const p = periods.get(key);
    if (!p) periods.set(key, { ...t.account, from: date, to: date });
    else {
      if (date < p.from) p.from = date;
      if (date > p.to) p.to = date;
    }
  }
  return [...periods.values()];
}

export function importRoutes(r: CaseRouter, db: PrismaClient) {
  // プレビュー（書き込まない）。既存の取引との重複は全ファイルで1つの索引を取り合う
  r.post('/:caseId/import/parse', async (c) => {
    let body: Record<string, unknown>;
    try {
      body = (await c.req.parseBody({ all: true })) as Record<string, unknown>;
    } catch {
      return fail(c, 'ファイルが見つかりません');
    }
    const files = uploadedFiles(body);
    if (files.length === 0) return fail(c, 'ファイルが見つかりません');
    const tooLarge = files.find((f) => f.size > MAX_FILE_BYTES);
    if (tooLarge) return fail(c, `ファイル '${tooLarge.name}' が大きすぎます（10MBまで）`);

    const caseId = c.get('caseId');
    const existing = await db.transaction.findMany({
      where: { caseId, date: { not: null } },
      select: {
        date: true,
        description: true,
        amountOut: true,
        amountIn: true,
        balance: true,
        // 重複の判定は口座の同一性（銀行名・支店名・口座番号）で見る
        account: { select: { bankName: true, branchName: true, accountNumber: true } },
      },
    });
    const index = buildExistingIndex(
      existing.map((t) => ({
        ...t,
        date: toDateString(t.date)!,
        bankName: t.account?.bankName ?? null,
        branchName: t.account?.branchName ?? null,
        accountNumber: t.account?.accountNumber ?? null,
      })),
    );

    const previews: PreviewFile[] = [];
    for (const [fileIndex, file] of files.entries()) {
      try {
        previews.push(...buildPreview(file.name, new Uint8Array(await file.arrayBuffer()), index));
      } catch (e) {
        if (!(e instanceof StatementImportError)) throw e;
        return c.json({ success: false, error: `ファイル '${file.name}' のエラー: ${e.message}`, details: { ...e.toDict(), fileIndex } }, 400);
      }
    }
    if (previews.length === 0) return fail(c, 'ファイルが見つかりません');

    // 分類の列（依頼24）: 書かれた名前を設定の分類に当て、無い行には取込で付く自動分類を見せる。
    // 知らない名前は unknownCategory に残して、手順3で人に読み替え先を選んでもらう
    const classifier = await getClassifierSettings(db, caseId);
    // 手順3で選べる分類。未分類は「自動」と同じ扱いなので選択肢に出さない
    const categories = importCategories(classifier)
      .map((x) => x.name)
      .filter((n) => n !== UNCATEGORIZED);
    const annotated = previews.map((f) => {
      const decided = decideCategories(f.rows, [...categories, UNCATEGORIZED], classifier);
      const candidates = decideCategories(
        f.rows.map(({ category: _category, ...row }) => row),
        [...categories, UNCATEGORIZED],
        classifier,
      );
      return {
        ...f,
        rows: f.rows.map(({ category: _raw, ...row }, i) => {
          const d = decided[i]!;
          const autoCategory = candidates[i]!.category;
          return d.source === 'csv'
            ? { ...row, category: d.category, autoCategory }
            : { ...row, autoCategory, ...(d.unknown !== undefined ? { unknownCategory: d.unknown } : {}) };
        }),
      };
    });
    return ok(c, { files: annotated, categories, accountPeriods: accountPeriodsOf(existing) });
  });

  // 取込できる形式の案内（依頼24）: 分類名とキーワードの例・贈与の閾値。指示文とひな形は画面で組み立てる
  r.get('/:caseId/import/format', async (c) => {
    const [classifier, history, classificationHistory] = await Promise.all([
      getClassifierSettings(db, c.get('caseId')),
      getOcrPromptHistory(db),
      getAiPromptHistory(db, 'classification'),
    ]);
    const current = currentOcrPrompt(history);
    const classificationCurrent = currentOcrPrompt(classificationHistory);
    return ok(c, {
      categories: importCategories(classifier),
      giftThreshold: classifier.giftThreshold,
      ocrPrompt: { currentVersion: current.version, currentRules: current.rules, versions: [...history.versions].reverse() },
      classificationPrompt: {
        currentVersion: classificationCurrent.version,
        currentRules: classificationCurrent.rules,
        versions: [...classificationHistory.versions].reverse(),
      },
    });
  });

  r.get('/:caseId/import/ocr-template', async (c) => {
    const classifier = await getClassifierSettings(db, c.get('caseId'));
    const file = await ocrExcelTemplate(importCategories(classifier).map((x) => x.name));
    return c.body(file.body, 200, { 'Content-Type': file.contentType, 'Content-Disposition': contentDisposition(file.filename) });
  });

  r.post('/:caseId/import/ocr-prompt', async (c) => {
    const body = await readBody(c);
    const rules = optionalText(body.rules);
    if (!rules) return fail(c, '次回から追加するルールを入力してください。');
    try {
      const history = await saveOcrPromptVersion(db, rules, optionalText(body.note) ?? '');
      const current = currentOcrPrompt(history);
      return ok(c, { version: current.version, message: `標準依頼文 Ver.${current.version} を保存しました。次の通帳から使用されます。` });
    } catch (e) {
      return fail(c, e instanceof Error ? e.message : '保存できませんでした。');
    }
  });

  r.post('/:caseId/import/classification-prompt', async (c) => {
    const body = await readBody(c);
    const rules = optionalText(body.rules);
    if (!rules) return fail(c, '次回から追加するルールを入力してください。');
    try {
      const history = await saveAiPromptVersion(db, 'classification', rules, optionalText(body.note) ?? '');
      const current = currentOcrPrompt(history);
      return ok(c, { version: current.version, message: `分類依頼文 Ver.${current.version} を保存しました。次回の分類から使用されます。` });
    } catch (e) {
      return fail(c, e instanceof Error ? e.message : '保存できませんでした。');
    }
  });

  // 手順3に入るときに、画面で決めた口座で重複を判定し直す（書き込まない）。送る形は確定と同じ
  r.post('/:caseId/import/check', async (c) => {
    const files = parseWizardFiles((await readBody(c)).files);
    if (!files.ok) return fail(c, files.error);
    return ok(c, { files: await checkWizardDuplicates(db, c.get('caseId'), files.value) });
  });

  // 確定。skipDuplicates を省けば重複は除外する（Django 版は常に除外していた）
  r.post('/:caseId/import/commit', async (c) => {
    const body = await readBody(c);
    const files = parseWizardFiles(body.files);
    if (!files.ok) return fail(c, files.error);
    const summary = await commitWizard(
      db,
      c.get('caseId'),
      files.value,
      body.skipDuplicates !== false,
      parseReview(body.review),
    );
    const { imported, skipped } = summary;
    const transferUnmatched = summary.attention.transferUnmatched;
    const message =
      skipped > 0
        ? `${imported}件の取引を取り込みました（${skipped}件の重複をスキップ）`
        : `${imported}件の取引を取り込みました`;
    return ok(c, {
      imported,
      skipped,
      transferUnmatched,
      // 取込の結果（依頼25）。画面の「取込の結果」がこれを見せる
      summary,
      message:
        transferUnmatched > 0
          ? `${message}。通帳間移動のうち${transferUnmatched}件は相手の取引がまだ見つかっていません（資金移動タブで確かめてください）`
          : message,
    });
  });

  r.post('/:caseId/import/direct', async (c) => {
    const rows = parseDirectRows((await readBody(c)).rows);
    if (!rows.ok) return fail(c, rows.error);
    if (rows.value.length === 0) return fail(c, '登録するデータがありません。');
    const count = await commitRows(db, c.get('caseId'), rows.value);
    return ok(c, { count, message: `${count}件の取引を登録しました。` });
  });
}
