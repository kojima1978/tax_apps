import type { Heir, HeirComposition, HeirType, SpouseAcquisitionMode, BeneficiaryOption } from '../types';
import { SPOUSE_DEDUCTION_LIMIT } from '../constants';
import { formatCurrency } from './formatters';

type BranchRank = 'rank1' | 'rank3';

export interface HeirBranch {
  heir: Heir;
  generation: number;
  relationLabel: string;
  label: string;
  representatives: HeirBranch[];
  inherits: boolean;
}

export function getBranchRelationLabel(rank: BranchRank, generation: number): string {
  if (rank === 'rank3') return generation === 1 ? '兄弟姉妹' : '甥姪';
  return ['子', '孫', 'ひ孫', '玄孫'][generation - 1] ?? `第${generation}世代の子孫`;
}

/** 入力・相続関係図・税額で同じ順番と続柄を使う。 */
export function getHeirBranches(heirs: Heir[], rank: BranchRank): HeirBranch[] {
  const countsByGeneration = new Map<number, number>();

  const build = (members: Heir[], generation: number): HeirBranch[] => members.map((heir) => {
    const index = (countsByGeneration.get(generation) ?? 0) + 1;
    countsByGeneration.set(generation, index);
    const relationLabel = getBranchRelationLabel(rank, generation);
    // 兄弟姉妹の代襲は甥姪まで。直系卑属は死亡した枝をさらにたどる。
    const representatives = heir.isDeceased && (rank === 'rank1' || generation === 1)
      ? build(heir.representatives ?? [], generation + 1)
      : [];
    return {
      heir,
      generation,
      relationLabel,
      label: `${relationLabel}${index}`,
      representatives,
      inherits: !heir.isDeceased || representatives.some((branch) => branch.inherits),
    };
  });

  return build(heirs, 1);
}

function getEffectiveAscendants(composition: HeirComposition): Heir[] {
  const living = composition.rank2Ascendants.filter((heir) => !heir.isDeceased);
  const parents = living.filter((heir) => heir.type === 'parent');
  return parents.length > 0 ? parents : living.filter((heir) => heir.type === 'grandparent');
}

/** 有効相続人の個別割合（代襲相続考慮） */
export interface EffectiveHeirShare {
  id: string;
  type: HeirType;
  /** 配偶者以外の相続人の中での割合 */
  ratio: number;
  label: string;
  relationLabel: string;
  representativeOf?: string;
  isSecondOrFurtherRepresentation?: boolean;
}

export function getEffectiveHeirShares(composition: HeirComposition): EffectiveHeirShare[] {
  const rank = composition.selectedRank;
  if (rank === 'none') return [];
  if (rank === 'rank2') {
    const ascendants = getEffectiveAscendants(composition);
    return ascendants.map((heir, index) => ({
      id: heir.id,
      type: heir.type,
      ratio: 1 / ascendants.length,
      label: getHeirLabel(heir.type, index, ascendants.length),
      relationLabel: getHeirLabel(heir.type, 0, 1),
    }));
  }

  const heirs = rank === 'rank1' ? composition.rank1Children : composition.rank3Siblings;
  const branches = getHeirBranches(heirs, rank);

  const distribute = (siblings: HeirBranch[], share: number, path: string[]): EffectiveHeirShare[] => {
    const inheriting = siblings.filter((branch) => branch.inherits);
    // 半血の兄弟姉妹は全血の半分。重みは元の兄弟姉妹の枝だけに適用する。
    const weights = inheriting.map(({ heir }) => rank === 'rank3' && path.length === 0 && !heir.isHalfSibling ? 2 : 1);
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

    return inheriting.flatMap((branch, index) => {
      const ratio = share * weights[index] / totalWeight;
      if (branch.heir.isDeceased) {
        return distribute(branch.representatives, ratio, [...path, branch.label]);
      }

      const type = path.length === 0
        ? (rank === 'rank1' ? 'child' : 'sibling')
        : (rank === 'rank1' ? 'grandchild' : 'nephew_niece');
      return [{
        id: branch.heir.id,
        type,
        ratio,
        label: path.length === 0 && heirs.length === 1 ? branch.relationLabel : branch.label,
        relationLabel: branch.relationLabel,
        representativeOf: path.length ? path.join(' → ') : undefined,
        isSecondOrFurtherRepresentation: path.length > 1,
      }];
    });
  };

  return distribute(branches, 1, []);
}

/** 有効な相続人数を、法定相続分の配分と同じ枝から求める。 */
export function getHeirInfo(composition: HeirComposition): {
  rank: number;
  totalHeirsCount: number;
  rankHeirsCount: number;
} {
  const rankHeirsCount = getEffectiveHeirShares(composition).length;
  const ranks = { none: 0, rank1: 1, rank2: 2, rank3: 3 };
  return {
    rank: rankHeirsCount > 0 ? ranks[composition.selectedRank] : 0,
    totalHeirsCount: (composition.hasSpouse ? 1 : 0) + rankHeirsCount,
    rankHeirsCount,
  };
}

/**
 * 相続人ラベルを生成（例: "子1", "兄弟姉妹2"）
 */
const HEIR_TYPE_LABELS: Record<string, string> = {
  spouse: '配偶者',
  child: '子',
  grandchild: '孫',
  parent: '親',
  grandparent: '祖父母',
  sibling: '兄弟姉妹',
  nephew_niece: '甥姪',
};

export function getHeirLabel(type: string, index: number, count: number): string {
  const base = HEIR_TYPE_LABELS[type] || type;
  return count > 1 ? `${base}${index + 1}` : base;
}

/**
 * 遺産の分割の方法を1行で表す（見出しへの併記用）
 *
 * 配偶者がいないときは取得割合の設定を使わず法定相続分で分けるため、
 * 設定が残っていても「法定相続分どおり」と表示する。
 */
export function getDivisionMethodLabel(
  composition: HeirComposition,
  spouseMode: SpouseAcquisitionMode,
): string {
  if (!composition.hasSpouse) return '法定相続分どおりに分割';
  switch (spouseMode.mode) {
    case 'legal': return '法定相続分どおりに分割';
    case 'limit160m': return `配偶者が${formatCurrency(SPOUSE_DEDUCTION_LIMIT)}まで取得`;
    case 'custom': return spouseMode.unit === 'percent'
      ? `配偶者が${spouseMode.value}％を取得`
      : `配偶者が${formatCurrency(spouseMode.value)}を取得`;
  }
}

/**
 * 相続人構成から受取人選択肢リストを生成（保険契約用）
 */
export function getBeneficiaryOptions(composition: HeirComposition): BeneficiaryOption[] {
  const options: BeneficiaryOption[] = [];

  if (composition.hasSpouse) {
    options.push({ id: 'spouse', label: '配偶者' });
  }

  for (const { id, label, representativeOf, isSecondOrFurtherRepresentation } of getEffectiveHeirShares(composition)) {
    const kind = isSecondOrFurtherRepresentation ? '再代襲' : '代襲';
    options.push({ id, label: representativeOf ? `${label}（${representativeOf}の${kind}）` : label });
  }

  return options;
}
