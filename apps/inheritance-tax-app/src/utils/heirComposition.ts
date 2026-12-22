import type { Heir, HeirComposition, HeirType, SpouseAcquisitionMode } from '../types';
import { generateId } from './idGenerator';
import { getHeirInfo } from './heirUtils';

/** 画面から増やせる人数の上限（押しっぱなしや打ち間違いの歯止め） */
export const HEIR_COUNT_MAX = 20;

type HeirListKey = 'rank1Children' | 'rank2Ascendants' | 'rank3Siblings';

const RANK_DEFAULTS = {
  rank1: { key: 'rank1Children', type: 'child' },
  rank2: { key: 'rank2Ascendants', type: 'parent' },
  rank3: { key: 'rank3Siblings', type: 'sibling' },
} as const satisfies Record<string, { key: HeirListKey; type: HeirType }>;

/** 人数を合わせる。減らすときは後ろから外し、残る人の設定（死亡・代襲者）と ID は変えない */
function resizeHeirs(heirs: Heir[], count: number, type: HeirType): Heir[] {
  const next = Math.max(0, Math.min(HEIR_COUNT_MAX, Math.trunc(count)));
  if (next <= heirs.length) return heirs.slice(0, next);
  const added = Array.from({ length: next - heirs.length }, (): Heir => ({ id: generateId(), type }));
  return [...heirs, ...added];
}

/** 順位を選ぶ。その順位に誰もいなければ1人入れておく（0人のまま計算へ進ませない） */
export function selectHeirRank(
  composition: HeirComposition,
  selectedRank: HeirComposition['selectedRank'],
): HeirComposition {
  if (selectedRank === 'none') return { ...composition, selectedRank };
  const { key, type } = RANK_DEFAULTS[selectedRank];
  const heirs = composition[key];
  return { ...composition, selectedRank, [key]: heirs.length > 0 ? heirs : resizeHeirs([], 1, type) };
}

/** 子・兄弟姉妹の人数を変える */
export function setPrimaryHeirCount(
  composition: HeirComposition,
  key: 'rank1Children' | 'rank3Siblings',
  type: HeirType,
  count: number,
): HeirComposition {
  return { ...composition, [key]: resizeHeirs(composition[key], count, type) };
}

/** 親・祖父母の人数を種類ごとに変える（並びは親→祖父母） */
export function setAscendantCount(
  composition: HeirComposition,
  type: 'parent' | 'grandparent',
  count: number,
): HeirComposition {
  const ofType = (t: 'parent' | 'grandparent') => composition.rank2Ascendants.filter(h => h.type === t);
  const resized = resizeHeirs(ofType(type), count, type);
  return {
    ...composition,
    rank2Ascendants: type === 'parent'
      ? [...resized, ...ofType('grandparent')]
      : [...ofType('parent'), ...resized],
  };
}

/**
 * 死亡の印を切り替える。印を付けたら代襲相続人を最低1人入れる。
 * 代襲相続人のいない死亡者はそもそも相続人ではないので、人数の側で外してもらう。
 */
export function setHeirDeceased(
  composition: HeirComposition,
  key: 'rank1Children' | 'rank3Siblings',
  id: string,
  isDeceased: boolean,
  representativeType: HeirType,
): HeirComposition {
  return {
    ...composition,
    [key]: composition[key].map(heir => {
      if (heir.id !== id) return heir;
      const representatives = heir.representatives ?? [];
      return {
        ...heir,
        isDeceased,
        representatives: isDeceased && representatives.length === 0
          ? resizeHeirs([], 1, representativeType)
          : representatives,
      };
    }),
  };
}

/** 代襲相続人（孫・甥姪）の人数を変える */
export function setRepresentativeCount(
  composition: HeirComposition,
  key: 'rank1Children' | 'rank3Siblings',
  id: string,
  representativeType: HeirType,
  count: number,
): HeirComposition {
  return {
    ...composition,
    [key]: composition[key].map(heir => heir.id === id
      ? { ...heir, representatives: resizeHeirs(heir.representatives ?? [], count, representativeType) }
      : heir),
  };
}

/** 相続人が1人もいない構成か */
export function hasNoHeirs(composition: HeirComposition): boolean {
  return getHeirInfo(composition).totalHeirsCount === 0;
}

/**
 * 税額に効く部分だけを取り出した相続人構成の署名。
 * 選んでいない順位の人数や ID の違いでは変わらない。
 */
export function compositionSignature(composition: HeirComposition): string {
  const { hasSpouse, selectedRank } = composition;
  const heirs = selectedRank === 'none' ? [] : composition[RANK_DEFAULTS[selectedRank].key];
  return JSON.stringify([
    hasSpouse,
    selectedRank,
    heirs.map(heir => [heir.type, heir.isDeceased ? heir.representatives?.length ?? 0 : null]),
  ]);
}

/** 配偶者がいないときは取得割合の設定を使わないので、署名にも入れない */
export function spouseModeSignature(composition: HeirComposition, spouseMode: SpouseAcquisitionMode): string {
  return composition.hasSpouse ? JSON.stringify(spouseMode) : '';
}
