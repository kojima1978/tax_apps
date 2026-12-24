import { add, div, equals, frac, mul, ONE, sub, sum, ZERO, type Fraction } from './fraction';
import { yenText } from './format';
import type { Asset, CaseBody, Disposition, Person, Portion, Share } from './schema';

/** 「誰に何分のいくつ」に関する共通の計算。遺留分・文案・確認一覧が同じ答えを使う。 */

export const portionOf = (portion: Pick<Portion, 'n' | 'd'>): Fraction => frac(portion.n, portion.d);
export const totalOf = (portions: Pick<Portion, 'n' | 'd'>[]): Fraction => sum(portions.map(portionOf));
export const addsUpToOne = (portions: Pick<Portion, 'n' | 'd'>[]): boolean => equals(totalOf(portions), ONE);

export const isWhole = (item: Disposition): boolean => item.mode === 'residue' || item.mode === 'all' || item.mode === 'ratio';
export const wholeDisposition = (body: CaseBody): Disposition | undefined => body.dispositions.find(isWhole);
export const dispositionOfAsset = (body: CaseBody, assetId: string): Disposition | undefined =>
  body.dispositions.find((item) => item.assetIds.includes(assetId));

export const activeShares = (item: Disposition | undefined): Share[] => (item?.shares ?? []).filter((share) => share.n > 0);

/** 預貯金の「うち○円は長男、残りは次男」の指定があるか */
export const hasAmounts = (item: Disposition | undefined): boolean => activeShares(item).some((share) => share.amount !== null);
/** 割合で分ける人。金額の指定があるときは「残り」を受け取る人だけになり、割合の合計もこの人たちで1にする */
export const ratioShares = (item: Disposition | undefined): Share[] => activeShares(item).filter((share) => share.amount === null);
export const amountTotal = (item: Disposition | undefined): number => activeShares(item).reduce((total, share) => total + (share.amount ?? 0), 0);

/** 金額の指定が、その財産の評価額では計算できない理由（「〜ため」に続く形）。評価額が空のことは「未評価の財産」で別に知らせる */
export function amountProblem(item: Disposition | undefined, value: number | null): string {
  if (!hasAmounts(item)) return '';
  if (activeShares(item).some((share) => share.amount === 0)) return '金額の入っていない人がいる';
  if (ratioShares(item).length === 0) return '「残り」を受け取る人がいない';
  if (value !== null && amountTotal(item) > value) return '金額の合計が預貯金の評価額を超えている';
  return '';
}

const amountLabel = (amount: number): string => amount === 0 ? '金額未入力'
  : amount % 10_000 === 0 ? `${(amount / 10_000).toLocaleString('ja-JP')}万円` : yenText(amount);

/** 画面・印刷で見せる1人分。「全部」「3/4」「1,000万円」「残り」「残りの1/2」 */
export function shareLabel(item: Disposition | undefined, share: Share, slash = '/'): string {
  if (share.amount !== null) return amountLabel(share.amount);
  const whole = share.n === share.d;
  if (hasAmounts(item)) return whole ? '残り' : `残りの${share.n}${slash}${share.d}`;
  return whole ? '全部' : `${share.n}${slash}${share.d}`;
}

/** 人ごとの取り分を、財産全体に対する割合で返す。金額の指定が計算できないときは null */
export function portionsOf(item: Disposition | undefined, value: number | null): { share: Share; portion: Fraction }[] | null {
  if (!hasAmounts(item)) return activeShares(item).map((share) => ({ share, portion: portionOf(share) }));
  if (value === null || value === 0 || amountProblem(item, value)) return null;
  const rest = frac(value - amountTotal(item), value);
  return activeShares(item).map((share) => ({
    share, portion: share.amount === null ? mul(rest, portionOf(share)) : frac(share.amount, value),
  }));
}

/** その人の子（存命で相続権のある人）。配偶者の子は「子」の親欄に出てこないので拾わない */
export function childrenOf(body: Pick<CaseBody, 'persons'>, personId: string): Person[] {
  return body.persons.filter((person) => person.parentPersonId === personId && !person.deceased && !person.excluded);
}

/**
 * 割当を「今日亡くなった場合に実際に受け取る人」へ直す。
 * 受取人がすでに亡くなっていれば予備の受取人へ送り、送り先が無い分は行き先なしとして返す。
 * 金額の指定は value（その財産の評価額）で割合に直す。直せないときは全部を行き先なしとする。
 */
export function resolveRecipients(body: CaseBody, item: Disposition | undefined, value: number | null = null): { recipients: Map<string, Fraction>; undecided: Fraction } {
  const recipients = new Map<string, Fraction>();
  const byId = new Map(body.persons.map((person) => [person.id, person]));
  const give = (personId: string, share: Fraction) => recipients.set(personId, add(recipients.get(personId) ?? ZERO, share));
  for (const { share, portion: amount } of portionsOf(item, value) ?? []) {
    if (!byId.get(share.personId)?.deceased) {
      give(share.personId, amount);
      continue;
    }
    if (share.fallback.kind === 'children') {
      const children = childrenOf(body, share.personId);
      children.forEach((child) => give(child.id, div(amount, frac(children.length))));
    } else if (share.fallback.kind === 'persons') {
      share.fallback.persons
        .filter((entry) => entry.n > 0 && !byId.get(entry.personId)?.deceased)
        .forEach((entry) => give(entry.personId, { n: amount.n * BigInt(entry.n), d: amount.d * BigInt(entry.d) }));
    }
  }
  const undecided = sub(ONE, sum([...recipients.values()]));
  return { recipients, undecided: undecided.n > 0n ? undecided : ZERO };
}

/** 渡し方が決まっていない財産。まとめて渡す相手がいれば、残りはそこに入るので無い */
export function undecidedAssets(body: CaseBody): Asset[] {
  if (activeShares(wholeDisposition(body)).length > 0) return [];
  return body.assets.filter((asset) => activeShares(dispositionOfAsset(body, asset.id)).length === 0);
}
