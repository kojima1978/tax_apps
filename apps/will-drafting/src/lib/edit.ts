import { addsUpToOne, dispositionOfAsset, hasAmounts, wholeDisposition } from './allocation';
import type { CaseBody, Disposition, DispositionMode, Share } from './schema';

/** 画面からの書き換え。どれも新しい案件を返し、行どうしのつながりを壊さない。 */

export type WholeMode = Extract<DispositionMode, 'residue' | 'all' | 'ratio'>;
export type AssetMode = Extract<DispositionMode, 'individual' | 'liquidate'>;

export const replaceById = <T extends { id: string }>(rows: T[], id: string, patch: Partial<T>): T[] =>
  rows.map((row) => row.id === id ? { ...row, ...patch } : row);

/** 1つ前か後ろと入れ替える。peer を渡すと、同じ組の中の隣と入れ替える */
export function moveRow<T extends { id: string }>(rows: T[], id: string, step: 1 | -1, peer: (row: T, moved: T) => boolean = () => true): T[] {
  const from = rows.findIndex((row) => row.id === id);
  if (from < 0) return rows;
  let to = from + step;
  while (to >= 0 && to < rows.length && !peer(rows[to], rows[from])) to += step;
  if (to < 0 || to >= rows.length) return rows;
  const next = [...rows];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** その人が使われている場所。空なら消してよい */
export function personUses(body: CaseBody, personId: string): string[] {
  const { executor, rites, debts, residence } = body.provisions;
  const uses: [boolean, string][] = [
    [body.persons.some((person) => person.parentPersonId === personId), 'ほかの人の「親にあたる人」'],
    [body.persons.some((person) => person.manualRepresenting === personId), '手入力した代襲の元の相続人'],
    [body.dispositions.some((item) => item.shares.some((share) => share.personId === personId)), '分け方'],
    [body.dispositions.some((item) => item.shares.some((share) => share.fallback.persons.some((entry) => entry.personId === personId))), '予備の受取人'],
    [body.dispositions.some((item) => item.obligations.some((entry) => entry.payerId === personId || entry.payeeId === personId)), '代償金・負担'],
    [body.gifts.some((gift) => gift.personId === personId), '贈与'],
    [executor.primary?.personId === personId || executor.next?.personId === personId, '遺言執行者'],
    [rites.personId === personId, '祭祀を引き継ぐ人'],
    [debts.shares.some((share) => share.personId === personId), '債務・葬儀費用を負担する人'],
    [residence.personId === personId, '配偶者居住権'],
  ];
  return uses.filter(([used]) => used).map(([, label]) => label);
}

export const removePerson = (body: CaseBody, personId: string): CaseBody =>
  personUses(body, personId).length > 0 ? body : { ...body, persons: body.persons.filter((person) => person.id !== personId) };

/** 財産を消す。その財産の渡し方と、配偶者居住権の指定もいっしょに外す */
export function removeAsset(body: CaseBody, assetId: string): CaseBody {
  const { residence } = body.provisions;
  return {
    ...body,
    assets: body.assets.filter((asset) => asset.id !== assetId),
    dispositions: body.dispositions
      .map((item) => ({ ...item, assetIds: item.assetIds.filter((id) => id !== assetId) }))
      .filter((item) => item.assetIds.length > 0 || item.mode === 'residue' || item.mode === 'all' || item.mode === 'ratio'),
    provisions: {
      ...body.provisions,
      residence: {
        ...residence,
        buildingAssetId: residence.buildingAssetId === assetId ? null : residence.buildingAssetId,
        landAssetId: residence.landAssetId === assetId ? null : residence.landAssetId,
      },
    },
  };
}

export const updateDisposition = (body: CaseBody, id: string, patch: Partial<Disposition>): CaseBody =>
  ({ ...body, dispositions: replaceById(body.dispositions, id, patch) });

/** 何も決まっていない渡し方は残さない（「決めていない財産」として扱うため） */
const prune = (body: CaseBody): CaseBody => ({
  ...body,
  dispositions: body.dispositions.filter((item) => item.mode !== 'individual' || item.shares.length > 0 || item.obligations.length > 0),
});

/** 人の枠を押したとき。入っていれば外し、入っていなければ足す。割合は選んだ人で等分に戻す */
export function toggleShare<T extends { personId: string; n: number; d: number }>(shares: T[], personId: string, create: (personId: string) => T, single = false): T[] {
  const removed = shares.some((share) => share.personId === personId);
  const rest = shares.filter((share) => share.personId !== personId);
  if (single) return removed ? [] : [create(personId)];
  // 等分していないところから1人外すだけなら、残りの人の割合は変えない（合計が1でないことは画面に出る）
  const next = removed ? rest : [...shares, create(personId)];
  return addsUpToOne(shares) || shares.length === 0 || !removed ? next.map((share) => ({ ...share, n: 1, d: next.length })) : next;
}

export const newShare = (personId: string): Share => ({ personId, n: 1, d: 1, amount: null, fallback: { kind: 'none', persons: [] } });

export function toggleAssetShare(body: CaseBody, assetId: string, personId: string, newId: string): CaseBody {
  const item = dispositionOfAsset(body, assetId);
  if (!item) {
    return { ...body, dispositions: [...body.dispositions, { id: newId, mode: 'individual', assetIds: [assetId], shares: [newShare(personId)], obligations: [] }] };
  }
  if (!hasAmounts(item)) return prune(updateDisposition(body, item.id, { shares: toggleShare(item.shares, personId, newShare) }));
  // 金額の人はそのまま残し、「残り」を受け取る人の中だけで等分に直す
  const removed = item.shares.some((share) => share.personId === personId);
  const next = removed ? item.shares.filter((share) => share.personId !== personId) : [...item.shares, newShare(personId)];
  return prune(updateDisposition(body, item.id, { shares: settleShares(next) }));
}

/** 「残り」を受け取る人を等分にする。1人だけになったら金額の指定を外して全部を渡す */
function settleShares(shares: Share[]): Share[] {
  if (shares.length === 1) return [{ ...shares[0], n: 1, d: 1, amount: null }];
  const rest = shares.filter((share) => share.amount === null).length;
  return shares.map((share) => ({ ...share, n: 1, d: share.amount === null ? rest : 1 }));
}

const withoutAmounts = (item: Disposition): Disposition =>
  item.shares.some((share) => share.amount !== null)
    ? { ...item, shares: item.shares.map((share) => ({ ...share, amount: null, n: 1, d: item.shares.length })) } : item;

/** 預貯金の「うち○円」を入れる。null で外す（外した人は「残り」の側に入る） */
export function setShareAmount(body: CaseBody, dispositionId: string, personId: string, amount: number | null): CaseBody {
  const item = body.dispositions.find((entry) => entry.id === dispositionId);
  if (!item) return body;
  const before = item.shares.find((share) => share.personId === personId);
  const shares = replaceShare(item.shares, personId, { amount });
  // 金額を打ち替えただけなら、残りの人の割合には触らない
  const switched = (before?.amount === null) !== (amount === null);
  return updateDisposition(body, dispositionId, { shares: switched ? settleShares(shares) : shares });
}
const replaceShare = (shares: Share[], personId: string, patch: Partial<Share>): Share[] =>
  shares.map((share) => share.personId === personId ? { ...share, ...patch } : share);

export function setAssetMode(body: CaseBody, assetId: string, mode: AssetMode, newId: string): CaseBody {
  const item = dispositionOfAsset(body, assetId);
  if (item) return prune(updateDisposition(body, item.id, mode === 'individual' ? { mode } : { ...withoutAmounts(item), mode }));
  if (mode === 'individual') return body;
  return { ...body, dispositions: [...body.dispositions, { id: newId, mode, assetIds: [assetId], shares: [], obligations: [] }] };
}

/** 「全財産」「割合」にすると、財産ごとの渡し方はなくなる */
export const droppedByWhole = (body: CaseBody, mode: WholeMode | null): number =>
  mode === 'all' || mode === 'ratio' ? body.dispositions.filter((item) => item.assetIds.length > 0).length : 0;

export function setWholeMode(body: CaseBody, mode: WholeMode | null, newId: string): CaseBody {
  const current = wholeDisposition(body);
  const others = body.dispositions.filter((item) => item !== current);
  if (mode === null) return { ...body, dispositions: others };
  const shares = current?.shares ?? [];
  const kept: Disposition = {
    id: current?.id ?? newId, mode, assetIds: [], obligations: current?.obligations ?? [],
    shares: mode === 'all' ? shares.slice(0, 1).map((share) => ({ ...share, n: 1, d: 1 })) : shares,
  };
  return { ...body, dispositions: mode === 'residue' ? [...others, kept] : [kept] };
}

/** 消した行を元の位置へ戻す。前にあった行の後ろに入れるので、消した後に足した行・動かした行はそのまま残る */
function putBack<T extends { id: string }>(current: T[], before: T[], after: T[]): T[] {
  const kept = new Set([...after, ...current].map((row) => row.id));
  const next = [...current];
  before.forEach((row, index) => {
    if (kept.has(row.id)) return;
    const previous = before.slice(0, index).reverse().map((entry) => next.findIndex((other) => other.id === entry.id)).find((at) => at >= 0);
    next.splice(previous === undefined ? 0 : previous + 1, 0, row);
  });
  return next.length === current.length ? current : next;
}

/**
 * 「消す」の取り消し。before → after で消えたものだけを current へ戻し、消した後の入力は残す。
 * 財産を戻すときは、いっしょに外れた渡し方と配偶者居住権の指定も戻す。
 */
export function restoreRemoved(current: CaseBody, before: CaseBody, after: CaseBody): CaseBody {
  const assets = putBack(current.assets, before.assets, after.assets);
  const returned = new Set(assets.filter((asset) => !current.assets.includes(asset)).map((asset) => asset.id));
  const whole = wholeDisposition(current);
  // 消した後に「全財産」「割合」へ切り替えていたら、財産ごとの渡し方は戻さない
  const perAsset = whole === undefined || whole.mode === 'residue';
  const dispositions = putBack(current.dispositions, perAsset ? before.dispositions : [], after.dispositions).map((item) => {
    const old = before.dispositions.find((entry) => entry.id === item.id);
    const left = after.dispositions.find((entry) => entry.id === item.id);
    if (!old || !left) return item;
    const lost = perAsset ? old.assetIds.filter((id) => returned.has(id) && !item.assetIds.includes(id)) : [];
    return { ...item, assetIds: [...item.assetIds, ...lost], obligations: putBack(item.obligations, old.obligations, left.obligations) };
  });
  const residence = { ...current.provisions.residence };
  for (const key of ['buildingAssetId', 'landAssetId'] as const) {
    const old = before.provisions.residence[key];
    if (old && returned.has(old) && residence[key] === null) residence[key] = old;
  }
  return {
    ...current, assets, dispositions,
    persons: putBack(current.persons, before.persons, after.persons),
    debts: putBack(current.debts, before.debts, after.debts),
    gifts: putBack(current.gifts, before.gifts, after.gifts),
    provisions: { ...current.provisions, residence },
  };
}
