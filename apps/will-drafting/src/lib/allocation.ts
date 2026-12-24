import { add, div, equals, frac, ONE, sub, sum, ZERO, type Fraction } from './fraction';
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

/** その人の子（存命で相続権のある人）。配偶者の子は「子」の親欄に出てこないので拾わない */
export function childrenOf(body: Pick<CaseBody, 'persons'>, personId: string): Person[] {
  return body.persons.filter((person) => person.parentPersonId === personId && !person.deceased && !person.excluded);
}

/**
 * 割当を「今日亡くなった場合に実際に受け取る人」へ直す。
 * 受取人がすでに亡くなっていれば予備の受取人へ送り、送り先が無い分は行き先なしとして返す。
 */
export function resolveRecipients(body: CaseBody, item: Disposition | undefined): { recipients: Map<string, Fraction>; undecided: Fraction } {
  const recipients = new Map<string, Fraction>();
  const byId = new Map(body.persons.map((person) => [person.id, person]));
  const give = (personId: string, share: Fraction) => recipients.set(personId, add(recipients.get(personId) ?? ZERO, share));
  for (const share of activeShares(item)) {
    const amount = portionOf(share);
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
