import { addsUpToOne, dispositionOfAsset, wholeDisposition } from './allocation';
import type { CaseBody, Disposition, DispositionMode, Share } from './schema';

/** 画面からの書き換え。どれも新しい案件を返し、行どうしのつながりを壊さない。 */

export type WholeMode = Extract<DispositionMode, 'residue' | 'all' | 'ratio'>;
export type AssetMode = Extract<DispositionMode, 'individual' | 'liquidate'>;

export const replaceById = <T extends { id: string }>(rows: T[], id: string, patch: Partial<T>): T[] =>
  rows.map((row) => row.id === id ? { ...row, ...patch } : row);

export function moveRow<T extends { id: string }>(rows: T[], id: string, step: 1 | -1): T[] {
  const from = rows.findIndex((row) => row.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= rows.length) return rows;
  const next = [...rows];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** その人が使われている場所。空なら消してよい */
export function personUses(body: CaseBody, personId: string): string[] {
  const { executor, rites, debts, residence } = body.provisions;
  const uses: [boolean, string][] = [
    [body.persons.some((person) => person.parentPersonId === personId), 'ほかの人の「親にあたる人」'],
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

export const newShare = (personId: string): Share => ({ personId, n: 1, d: 1, fallback: { kind: 'none', persons: [] } });

export function toggleAssetShare(body: CaseBody, assetId: string, personId: string, newId: string): CaseBody {
  const item = dispositionOfAsset(body, assetId);
  if (!item) {
    return { ...body, dispositions: [...body.dispositions, { id: newId, mode: 'individual', assetIds: [assetId], shares: [newShare(personId)], obligations: [] }] };
  }
  return prune(updateDisposition(body, item.id, { shares: toggleShare(item.shares, personId, newShare) }));
}

export function setAssetMode(body: CaseBody, assetId: string, mode: AssetMode, newId: string): CaseBody {
  const item = dispositionOfAsset(body, assetId);
  if (item) return prune(updateDisposition(body, item.id, { mode }));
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
