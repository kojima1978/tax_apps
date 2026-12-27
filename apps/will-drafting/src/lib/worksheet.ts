import { activeShares, dispositionOfAsset, portionsOf, shareLabel, wholeDisposition } from './allocation';
import { ASSET_TYPES, assetTitle, filledGroups, groupNote } from './asset-types';
import { aboutYen, yenText } from './format';
import { add, compare, floorYen, frac, mul, sum, ZERO } from './fraction';
import type { ReserveResult } from './reserve';
import type { CaseBody, Disposition, Person, Share } from './schema';

/**
 * お客様と相談しながら分け方を決める「相談シート」（SPEC 2.9）。
 * 印刷と Word が同じ中身を使う。決まっていない欄は、その場で書き込める空欄のまま出す。
 */

export const WORKSHEET_TITLE = '分け方の相談シート';
/** 表の列の幅（mm）。印刷と Word が同じ幅を使う。A4 横の本文幅 273mm */
export const WORKSHEET_WIDTHS = [12, 91, 32, 66, 72];
export const WORKSHEET_MANY_WIDTHS = [12, 65, 30, 106, 60];
const BLANK_GUIDE = '受け取る人の□に印を付け、2人以上のときは（　）に割合を書いてください。預貯金は「1,000万円」「残り」のように、金額でも書けます。代償金は、財産を受け取る人がほかの方へ払うお金です。決まらない財産は空欄のままでかまいません。';
const FILLED_GUIDE = 'ご相談で決めた内容です。未決定の財産には、候補と書き込み欄を残しています。';
/** 財産の聞き漏れを書き足すための空の行 */
const EXTRA_ROWS = 3;

/** 財産を渡せる人。すでに分け方で使っている人は、亡くなっていても出す */
export function receivers(body: CaseBody): Person[] {
  const used = new Set(body.dispositions.flatMap((item) => item.shares.map((share) => share.personId)));
  return body.persons.filter((person) => !person.deceased || used.has(person.id));
}

export interface WorksheetRow { key: string; /** 種類の見出し。その種類の最初の行にだけ入れる */ group?: string; number: string; what: string; value: string; who: string[]; how: string[] }
export function worksheetGroups(rows: WorksheetRow[]) {
  const groups: { title: string; rows: WorksheetRow[] }[] = [];
  for (const row of rows) {
    if (row.group || row.key === 'whole' || groups.length === 0) groups.push({ title: row.group ?? 'まとめて渡す財産', rows: [] });
    groups.at(-1)!.rows.push(row);
  }
  return groups;
}

export interface Worksheet {
  /** 表の前に置く案内 */
  guide: string;
  rows: WorksheetRow[];
  /** 財産の一覧とは別に決めること */
  others: { label: string; options: string[] }[];
  /** 人ごとの合計。書き込み用では出さない */
  totals: { label: string; amount: string; percent: string; shortage: string }[];
  notes: string[];
}

const mark = (checked: boolean) => (checked ? '☑' : '□');

/** 人ごとの合計と、まだ決まっていない分。割合は財産全体に対するもの */
export function worksheetTotals(body: CaseBody, reserve: ReserveResult) {
  const total = sum(body.assets.map((asset) => frac(asset.value ?? 0)));
  const received = new Map(reserve.rows.map((row) => [row.personId, row]));
  const percentOf = (value: number) => total.n === 0n ? '－' : `${Math.round(value * 100 / floorYen(total))}%`;
  const rows = receivers(body).map((person) => {
    const row = received.get(person.id);
    const amount = floorYen(row?.received ?? ZERO);
    const short = row?.isHeir && reserve.blockers.length === 0 && compare(row.reserve, ZERO) > 0 && compare(row.shortage, ZERO) > 0;
    return { person, amount, percent: percentOf(amount), shortage: short ? floorYen(row.shortage) : 0 };
  });
  const open = floorYen(reserve.rows.reduce((left, row) => add(left, row.undecided), ZERO));
  return { rows, open, openPercent: percentOf(open), total: floorYen(total) };
}

/** その渡し方で、1人が受け取る額の目安。未評価なら空 */
export function shareYen(value: number | null, item: Disposition | undefined, personId: string): string {
  const mine = value === null ? undefined : portionsOf(item, value)?.find((entry) => entry.share.personId === personId);
  // 金額で決めた人は、決めた額がそのまま出ているので目安は付けない
  return value === null || !mine || mine.share.amount !== null ? '' : aboutYen(floorYen(mul(frac(value), mine.portion)));
}

export function worksheet(body: CaseBody, reserve: ReserveResult, filled: boolean): Worksheet {
  const persons = receivers(body);
  const chosen = (id: string | null, undecided: string) => id === null ? undecided : body.persons.find((person) => person.id === id)?.name || '氏名未入力';
  const who = (item: Disposition | undefined, deposit = false) => {
    const shares = filled ? activeShares(item) : [];
    const shown = shares.length > 0 ? persons.filter((person) => shares.some((share) => share.personId === person.id)) : persons;
    return shown.map((person) => {
      const share = shares.find((entry) => entry.personId === person.id);
      const part = share ? shareLabel(item, share, '／') : shares.length > 0 ? '' : deposit ? '（　　　　　）' : '（　　／　　）';
      return `${mark(share !== undefined)} ${person.name || '氏名未入力'}${part && ` ${part}`}`;
    });
  };
  const how = (item: Disposition | undefined, sellable: boolean) => {
    const decided = filled && activeShares(item).length > 0 ? item : undefined;
    const money = decided?.obligations.filter((entry) => entry.kind === 'compensation') ?? [];
    const burden = decided?.obligations.filter((entry) => entry.kind === 'burden') ?? [];
    return [
      ...(sellable ? decided ? [decided.mode === 'liquidate' ? '☑ 売って分ける' : '☑ そのまま渡す'] : ['□ そのまま渡す', '□ 売って分ける'] : []),
      ...(money.length === 0 ? (decided ? [] : ['□ 代償金（　　　　）']) : money.map((entry) =>
        `☑ ${chosen(entry.payerId, '（払う人は未定）')}が${chosen(entry.payeeId, '（受け取る人は未定）')}へ${entry.amount === null ? 'お金（金額は未定）' : yenText(entry.amount)}を払う${entry.months ? `（相続開始から${entry.months}か月以内）` : ''}`)),
      ...(burden.length === 0 ? (decided ? [] : ['□ お願いごと（　　　　）']) : burden.map((entry) => `☑ ${chosen(entry.payerId, '（相手は未定）')}にお願いすること: ${entry.content || '（未定）'}`)),
    ];
  };
  const whole = wholeDisposition(body);
  const all = filled && whole !== undefined && whole.mode !== 'residue' && activeShares(whole).length > 0;
  const wholeRow: WorksheetRow = {
    key: 'whole', number: '', what: all ? '財産すべて' : '上に書いていない財産すべて', value: '', who: who(whole), how: how(whole, false),
  };
  const groups = filledGroups(body.assets);
  const ordered = groups.flatMap((group) => group.assets);
  const rows: WorksheetRow[] = [
    ...groups.flatMap((group) => group.assets.map((asset, index): WorksheetRow => {
      const item = dispositionOfAsset(body, asset.id);
      const base = { key: asset.id, group: index === 0 ? `${group.label}　${groupNote(group)}` : undefined, number: String(ordered.indexOf(asset) + 1), what: `${ASSET_TYPES[asset.type].label}\n${assetTitle(asset)}`, value: asset.value === null ? '' : yenText(asset.value) };
      return all ? { ...base, who: ['「財産すべて」のとおり'], how: [] } : { ...base, who: who(item, asset.type === 'deposit'), how: how(item, true) };
    })),
    ...(filled ? [] : Array.from({ length: EXTRA_ROWS }, (_, index): WorksheetRow => ({
      key: `extra-${index}`, group: index === 0 ? 'ほかの財産（書き足す欄）' : undefined, number: String(body.assets.length + index + 1), what: '\n', value: '', who: who(undefined), how: how(undefined, true),
    }))),
    wholeRow,
  ];
  const totals = worksheetTotals(body, reserve);
  const message = body.provisions.message.text.trim();
  const { debts, executor, rites } = body.provisions;
  /** 決めた内容の紙では、決まった人に印を付ける。書き込み用は空欄のまま */
  const names = (picked: Pick<Share, 'personId' | 'n' | 'd'>[] = []) => persons.map((person) => {
    const mine = filled ? picked.find((entry) => entry.personId === person.id) : undefined;
    return `${mark(mine !== undefined)} ${person.name || '氏名未入力'}${mine && picked.length > 1 ? ` ${mine.n}／${mine.d}` : ''}`;
  });
  const one = (id: string | null | undefined) => id ? [{ personId: id, n: 1, d: 1 }] : [];
  const fallbacks = !filled ? [] : [...new Set(body.dispositions.flatMap((item) => activeShares(item)).filter((entry) => entry.fallback.kind !== 'none').map((entry) =>
    `☑ ${chosen(entry.personId, '')}の分は、${entry.fallback.kind === 'children' ? 'その人の子' : entry.fallback.persons.map((next) => chosen(next.personId, '')).join('・') || '（未定）'}へ`))];
  // 家族の一覧に無い執行者（専門家など）は、名前をそのまま出す
  const primary = filled ? executor.primary : null;
  const outside = primary !== null && !persons.some((person) => person.id === primary.personId);
  return {
    guide: filled ? FILLED_GUIDE : BLANK_GUIDE,
    rows,
    others: [
      { label: '受け取る人が先に亡くなっていたとき', options: fallbacks.length > 0 ? fallbacks : ['□ その人の子へ', '□ ほかの人へ（　　　　　　　　　　）'] },
      ...(body.debts.length > 0 ? [{ label: '借入金などを払う人', options: names(debts.shares) }] : []),
      { label: '遺言のとおりに手続きをする人（遺言執行者）', options: [...names(one(primary?.personId)), outside ? `☑ ${primary.name || '氏名未入力'}` : '□ 専門家など（　　　　　　　　　　）',
        ...(filled && executor.next ? [`☑ 予備: ${executor.next.personId ? chosen(executor.next.personId, '') : executor.next.name || '氏名未入力'}`] : [])] },
      { label: 'お墓や仏壇を守る人', options: names(one(rites.personId)) },
      { label: 'ご家族へ伝えたいこと\n（感謝の気持ち、分け方の理由、葬儀の希望など）', options: filled && message ? [message] : [] },
    ],
    totals: !filled ? [] : [
      ...totals.rows.map(({ person, amount, percent, shortage }) => ({
        label: `${person.name || '氏名未入力'}${person.relationLabel ? `（${person.relationLabel}）` : ''}`, amount: yenText(amount), percent, shortage: shortage > 0 ? yenText(shortage) : 'なし',
      })),
      ...(totals.open > 0 ? [{ label: 'まだ決まっていない分', amount: yenText(totals.open), percent: totals.openPercent, shortage: '－' }] : []),
    ].map((row) => reserve.blockers.length > 0 ? { ...row, shortage: '計算できません' } : row),
    notes: filled ? [
      '金額は、いまの評価額をもとにした目安です。相続のときの価額で変わります。相続税や、売るときの費用・税金は入っていません。',
      '遺留分は、一定の相続人に法律で守られた最低限の取り分です。まだ決まっていない分は、法定相続分で分けるものとして計算しています。',
    ] : [],
  };
}
