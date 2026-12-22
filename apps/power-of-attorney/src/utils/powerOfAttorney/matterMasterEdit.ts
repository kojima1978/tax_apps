import {
  MATTER_PRESETS,
  PURPOSES,
  PURPOSE_LABELS,
  type MatterMaster,
  type MatterPresetId,
  type Purpose,
} from '@/constants/powerOfAttorneyMatters';

type Matter = MatterMaster['matters'][Purpose][number];

const idsOf = (list: Matter[]) => list.map((matter) => matter.id);
const byId = (list: Matter[]) => new Map(list.map((matter) => [matter.id, matter]));

/** primary の並びを保ち、other にだけある事項を other での1つ前の事項の後ろへ入れる */
const combineOrder = (primary: string[], other: string[]): string[] => {
  const result = [...primary];
  other.forEach((id, index) => {
    if (result.includes(id)) return;
    const before = other.slice(0, index).reverse().find((candidate) => result.includes(candidate));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, id);
  });
  return result;
};

const presetsOf = (matters: MatterMaster['matters'], has: (presetId: MatterPresetId, matterId: string) => boolean) =>
  Object.fromEntries(
    MATTER_PRESETS.map(({ id }) => [id, idsOf(matters.inheritance).filter((matterId) => has(id, matterId))]),
  ) as MatterMaster['presets'];

/** 保存済みの一覧にあって、編集中の一覧から消した事項 */
export const removedMatters = (saved: MatterMaster, current: MatterMaster, purpose: Purpose): Matter[] => {
  const left = new Set(idsOf(current.matters[purpose]));
  return saved.matters[purpose].filter((matter) => !left.has(matter.id));
};

/** 消した事項を、保存済みの文面・提出先の印のまま元の位置へ戻す */
export const restoreMatter = (saved: MatterMaster, current: MatterMaster, purpose: Purpose, matterId: string): MatterMaster => {
  const list = current.matters[purpose];
  const matter = saved.matters[purpose].find(({ id }) => id === matterId);
  if (!matter || list.some(({ id }) => id === matterId)) return current;
  const items = byId([...list, matter]);
  const order = combineOrder(idsOf(list), idsOf(saved.matters[purpose])).filter((id) => items.has(id));
  const matters = { ...current.matters, [purpose]: order.map((id) => items.get(id)!) };
  return {
    matters,
    presets: presetsOf(matters, (presetId, id) => (id === matterId ? saved : current).presets[presetId].includes(id)),
  };
};

/** 同じ区分の中で先に同じ文面がある事項（id → 先にある方の番号）。空白の違いは同じ文面とみなす */
export const duplicateMatters = (list: Matter[]): Map<string, number> => {
  const first = new Map<string, number>();
  const duplicates = new Map<string, number>();
  list.forEach(({ id, text }, index) => {
    const key = text.replace(/\s/g, '');
    if (!key) return;
    const found = first.get(key);
    if (found === undefined) first.set(key, index + 1);
    else duplicates.set(id, found);
  });
  return duplicates;
};

const head = (text: string) => {
  const trimmed = text.trim();
  return trimmed.length > 20 ? `${trimmed.slice(0, 20)}…` : trimmed || '空の事項';
};

/**
 * 編集中にほかの画面が先に保存したとき、自分の変更を残したまま相手の変更を取り込む。
 * notes は、両方の変更がぶつかって人に確かめてもらう所。
 */
export function mergeMatterMaster(base: MatterMaster, mine: MatterMaster, latest: MatterMaster): { master: MatterMaster; notes: string[] } {
  const notes: string[] = [];
  const mergeList = (purpose: Purpose): Matter[] => {
    const [before, own, theirs] = [base, mine, latest].map((master) => byId(master.matters[purpose]));
    const label = PURPOSE_LABELS[purpose];
    const ownIds = [...own.keys()];
    const kept = [...before.keys()].filter((id) => own.has(id));
    const reordered = kept.join('\n') !== ownIds.filter((id) => before.has(id)).join('\n');
    const order = reordered ? combineOrder(ownIds, [...theirs.keys()]) : combineOrder([...theirs.keys()], ownIds);

    return order.flatMap((id): Matter[] => {
      const [b, o, t] = [before.get(id), own.get(id), theirs.get(id)];
      if (o && t) {
        if (!b || t.text === b.text || t.text === o.text) return [o];
        if (o.text === b.text) return [t];
        notes.push(`${label}の「${head(b.text)}」は、ほかの画面では「${t.text}」に変わっています。保存すると今の入力で上書きします。`);
        return [o];
      }
      if (o) {
        if (!b) return [o];
        if (o.text === b.text) return [];
        notes.push(`${label}の「${head(o.text)}」は、ほかの画面では削除されています。入力した文面を残しました。`);
        return [o];
      }
      if (!t) return [];
      if (!b) return [t];
      if (t.text === b.text) return [];
      notes.push(`${label}の「${head(t.text)}」は、削除した後にほかの画面で文面が変わったため、一覧に戻しました。`);
      return [t];
    });
  };

  const matters = Object.fromEntries(PURPOSES.map((purpose) => [purpose, mergeList(purpose)])) as MatterMaster['matters'];
  const presets = presetsOf(matters, (presetId, id) => {
    const [b, o, t] = [base, mine, latest].map((master) => master.presets[presetId].includes(id));
    // どちらかの一覧に無い事項は、ある方の印に従う
    if (!mine.matters.inheritance.some((matter) => matter.id === id)) return t;
    if (!latest.matters.inheritance.some((matter) => matter.id === id)) return o;
    return o === b ? t : o;
  });
  return { master: { matters, presets }, notes };
}
