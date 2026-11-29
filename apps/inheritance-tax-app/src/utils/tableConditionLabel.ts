import type { HeirComposition } from '../types';
import { getEffectiveHeirShares, getHeirLabel } from './heirUtils';

/** 人数の内訳と代襲元を併記し、枝ごとの人数が異なる場合も条件を追えるようにする。 */
export function buildTableConditionLabel(composition: HeirComposition): string {
  const parts = [`配偶者：${composition.hasSpouse ? 'あり' : 'なし'}`];
  const counts = new Map<string, number>();
  for (const heir of getEffectiveHeirShares(composition)) {
    counts.set(heir.type, (counts.get(heir.type) ?? 0) + 1);
  }
  const summary = [...counts].map(([type, count]) => {
    const representative = type === 'grandchild' || type === 'nephew_niece';
    return `${getHeirLabel(type, 0, 1)}${count}人${representative ? '（代襲）' : ''}`;
  });
  parts.push(`相続人：${summary.join('・') || 'なし'}`);

  const heirs = composition.selectedRank === 'rank1' ? composition.rank1Children
    : composition.selectedRank === 'rank3' ? composition.rank3Siblings : [];
  const primaryLabel = composition.selectedRank === 'rank1' ? '子' : '兄弟姉妹';
  const representativeLabel = composition.selectedRank === 'rank1' ? '孫' : '甥姪';
  const branches = heirs.flatMap((heir, index) => {
    if (!heir.isDeceased) return [];
    const count = heir.representatives?.length ?? 0;
    return [`${primaryLabel}${index + 1}（死亡）→${count > 0 ? `${representativeLabel}${count}人が代襲` : '代襲者なし'}`];
  });
  if (branches.length > 0) parts.push(branches.join('・'));
  return parts.join(' ／ ');
}
