import type { HeirComposition } from '../types';
import { getBranchRelationLabel, getEffectiveHeirShares, getHeirBranches, type HeirBranch } from './heirUtils';

/** 人数の内訳と代襲元を併記し、枝ごとの人数が異なる場合も条件を追えるようにする。 */
export function buildTableConditionLabel(composition: HeirComposition): string {
  const parts = [`配偶者：${composition.hasSpouse ? 'あり' : 'なし'}`];
  const counts = new Map<string, number>();
  for (const heir of getEffectiveHeirShares(composition)) {
    const suffix = heir.isSecondOrFurtherRepresentation ? '（再代襲）' : heir.representativeOf ? '（代襲）' : '';
    const key = `${heir.relationLabel} ${suffix}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const summary = [...counts].map(([key, count]) => {
    const [relation, suffix] = key.split(' ');
    return `${relation}${count}人${suffix}`;
  });
  parts.push(`相続人：${summary.join('・') || 'なし'}`);

  const rank = composition.selectedRank;
  if (rank === 'rank1' || rank === 'rank3') {
    const heirs = rank === 'rank1' ? composition.rank1Children : composition.rank3Siblings;
    const notes: string[] = [];
    const recordBranches = (branches: HeirBranch[]) => {
      for (const { heir, label, generation, inherits, representatives } of branches) {
        const name = heir.isHalfSibling ? `${label}（父母の一方のみが同じ）` : label;
        if (!heir.isDeceased) {
          if (heir.isHalfSibling) notes.push(name);
          continue;
        }
        const count = representatives.filter((branch) => !branch.heir.isDeceased).length;
        const relation = getBranchRelationLabel(rank, generation + 1);
        const detail = count > 0 ? `${relation}${count}人が${generation > 1 ? '再代襲' : '代襲'}`
          : inherits ? `${relation}の子孫が再代襲` : '代襲者なし';
        notes.push(`${name}（死亡）→${detail}`);
        recordBranches(representatives);
      }
    };
    recordBranches(getHeirBranches(heirs, rank));
    if (notes.length > 0) parts.push(notes.join('・'));
  }
  return parts.join(' ／ ');
}
