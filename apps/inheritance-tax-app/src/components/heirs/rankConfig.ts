import type { HeirType } from '../../types';

export type RankConfig = {
  rankKey: 'rank1Children' | 'rank3Siblings';
  selectedRank: 'rank1' | 'rank3';
  primaryType: HeirType;
  representativeType: HeirType;
  primaryLabel: string;
  representativeLabel: string;
};

export const RANK1_CONFIG: RankConfig = {
  rankKey: 'rank1Children',
  selectedRank: 'rank1',
  primaryType: 'child',
  representativeType: 'grandchild',
  primaryLabel: '子',
  representativeLabel: '孫',
};

export const RANK3_CONFIG: RankConfig = {
  rankKey: 'rank3Siblings',
  selectedRank: 'rank3',
  primaryType: 'sibling',
  representativeType: 'nephew_niece',
  primaryLabel: '兄弟姉妹',
  representativeLabel: '甥姪',
};
