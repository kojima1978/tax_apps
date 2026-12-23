import type { Heir, HeirComposition, HeirType, SpouseAcquisitionMode } from '../types';
import { generateId } from './idGenerator';
import { getHeirInfo } from './heirUtils';

/** 画面から増やせる人数の上限（押しっぱなしや打ち間違いの歯止め） */
export const HEIR_COUNT_MAX = 20;

type HeirListKey = 'rank1Children' | 'rank2Ascendants' | 'rank3Siblings';
type RepresentableHeirListKey = 'rank1Children' | 'rank3Siblings';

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

function updateHeir(
  heirs: Heir[],
  id: string,
  update: (heir: Heir) => Heir,
  includeDescendants: boolean,
): Heir[] {
  return heirs.map((heir) => {
    if (heir.id === id) return update(heir);
    if (includeDescendants && heir.isDeceased && heir.representatives?.length) {
      return { ...heir, representatives: updateHeir(heir.representatives, id, update, true) };
    }
    return heir;
  });
}

/** 死亡の印を付け、代襲者が空なら入力欄を1人分用意する。 */
export function setHeirDeceased(
  composition: HeirComposition,
  key: RepresentableHeirListKey,
  id: string,
  isDeceased: boolean,
  representativeType: HeirType,
): HeirComposition {
  return {
    ...composition,
    [key]: updateHeir(composition[key], id, (heir) => ({
      ...heir,
      isDeceased,
      representatives: isDeceased && !heir.representatives?.length
        ? resizeHeirs([], 1, representativeType)
        : heir.representatives,
    }), key === 'rank1Children'),
  };
}

/** 代襲相続人（孫・甥姪）の人数を変える */
export function setRepresentativeCount(
  composition: HeirComposition,
  key: RepresentableHeirListKey,
  id: string,
  representativeType: HeirType,
  count: number,
): HeirComposition {
  return {
    ...composition,
    [key]: updateHeir(composition[key], id, (heir) => ({
      ...heir,
      representatives: resizeHeirs(heir.representatives ?? [], count, representativeType),
    }), key === 'rank1Children'),
  };
}

export function setHalfSibling(composition: HeirComposition, id: string, isHalfSibling: boolean): HeirComposition {
  return {
    ...composition,
    rank3Siblings: updateHeir(composition.rank3Siblings, id, (heir) => ({ ...heir, isHalfSibling }), false),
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
  const signature = (heir: Heir, includeHalfSibling: boolean): unknown => [
    heir.type,
    includeHalfSibling && (heir.isHalfSibling ?? false),
    heir.isDeceased ? (heir.representatives ?? []).map((descendant) => signature(descendant, false)) : null,
  ];
  return JSON.stringify([hasSpouse, selectedRank, heirs.map((heir) => signature(heir, selectedRank === 'rank3'))]);
}

/** 配偶者がいないときは取得割合の設定を使わないので、署名にも入れない */
export function spouseModeSignature(composition: HeirComposition, spouseMode: SpouseAcquisitionMode): string {
  return composition.hasSpouse ? JSON.stringify(spouseMode) : '';
}
