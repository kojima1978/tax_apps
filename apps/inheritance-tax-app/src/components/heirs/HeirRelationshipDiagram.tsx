import Network from 'lucide-react/icons/network';
import type { HeirComposition } from '../../types';
import { formatFraction } from '../../utils/formatters';
import { getEffectiveHeirShares, getHeirBranches, getHeirInfo, type HeirBranch } from '../../utils/heirUtils';
import { getLegalShareRatios } from '../../utils/taxCore';
import { SectionHeader } from '../SectionHeader';
import { RANK1_CONFIG, RANK3_CONFIG } from './rankConfig';

const NODE = 'inline-flex min-h-8 shrink-0 items-center gap-x-2 whitespace-nowrap rounded-md border px-2 py-1 leading-5';
const HEIR_NODE = `${NODE} border-green-200 bg-white text-green-900`;
const BRANCH_ROW = 'relative flex items-start pb-2 last:pb-0 before:absolute before:inset-y-0 before:border-gray-400 first:before:top-4 last:before:bottom-auto last:before:h-4 first:last:before:hidden after:absolute after:top-4 after:w-4 after:border-t after:border-gray-400';
const RIGHT_BRANCH = `${BRANCH_ROW} pl-4 before:left-0 before:border-l after:left-0`;
const PARENT_BRANCH = `${BRANCH_ROW} justify-end pr-4 before:right-0 before:border-r after:right-0`;

interface RelationshipBranch {
  id: string;
  label: string;
  legalShare?: number;
  isDeceased?: boolean;
  isHalfSibling?: boolean;
  inherits?: boolean;
  representatives?: RelationshipBranch[];
}

function getBranches(composition: HeirComposition, othersRatio: number): RelationshipBranch[] {
  switch (composition.selectedRank) {
    case 'none':
      return [];
    case 'rank2':
      return getEffectiveHeirShares(composition).map(({ id, label, ratio }) => ({ id, label, legalShare: ratio * othersRatio }));
    case 'rank1':
    case 'rank3': {
      const config = composition.selectedRank === 'rank1' ? RANK1_CONFIG : RANK3_CONFIG;
      const legalShares = new Map(getEffectiveHeirShares(composition).map(({ id, ratio }) => [id, ratio * othersRatio]));
      const toRelationshipBranch = ({ heir, label, inherits, representatives }: HeirBranch): RelationshipBranch => ({
        id: heir.id,
        label,
        legalShare: legalShares.get(heir.id),
        inherits,
        isDeceased: heir.isDeceased,
        isHalfSibling: heir.isHalfSibling,
        representatives: representatives.map(toRelationshipBranch),
      });
      return getHeirBranches(composition[config.rankKey], config.selectedRank).map(toRelationshipBranch);
    }
  }
}

function LegalShare({ share }: { share?: number }) {
  if (share === undefined) return null;
  return (
    <span className="border-l border-green-200 pl-2 text-xs font-semibold tabular-nums text-green-900">
      <span className="sr-only">法定相続分 </span>
      {share === 1 ? '1/1' : formatFraction(share)}
    </span>
  );
}

function HeirNode({ label, legalShare }: { label: string; legalShare?: number }) {
  return <span className={`${HEIR_NODE} justify-center`}>{label}<LegalShare share={legalShare} /></span>;
}

function DecedentAndSpouse({ spouseShare, spouseAbove = false, branchesFromCouple = false }: {
  spouseShare: number;
  spouseAbove?: boolean;
  branchesFromCouple?: boolean;
}) {
  return (
    <div className={`flex items-stretch ${spouseAbove ? 'flex-col-reverse' : 'flex-col'}`}>
      <span className={`${NODE} justify-center border-gray-800 bg-gray-800 font-semibold text-white`}>
        被相続人
      </span>
      {spouseShare > 0 && (
        <>
          <span aria-hidden="true" className="relative flex h-6 justify-center">
            <span className="w-1.5 border-x border-gray-500" />
            {branchesFromCouple && <span className="absolute left-1/2 right-0 top-3 border-t border-gray-400" />}
          </span>
          <HeirNode label="配偶者" legalShare={spouseShare} />
        </>
      )}
    </div>
  );
}

function RelationshipBranchRow({ branch, depth = 0 }: { branch: RelationshipBranch; depth?: number }) {
  const { label, legalShare, isDeceased, isHalfSibling, inherits, representatives = [] } = branch;
  const hasRepresentatives = representatives.length > 0;

  return (
    <li className={RIGHT_BRANCH}>
      <span className={isDeceased ? `${NODE} border-gray-300 bg-gray-100 text-gray-700` : HEIR_NODE}>
        {label}
        {isHalfSibling && <span className="text-xs">父母の一方のみが同じ</span>}
        {isDeceased && <span className="text-xs">{inherits ? '被代襲者・死亡' : '死亡'}</span>}
        {!isDeceased && depth > 0 && <span className="text-xs">{depth > 1 ? '再代襲' : '代襲相続'}</span>}
        <LegalShare share={legalShare} />
      </span>
      {hasRepresentatives && (
        <>
          <span aria-hidden="true" className="mt-4 w-4 shrink-0 border-t border-gray-400" />
          <ul aria-label={`${label}の代襲相続人`}>
            {representatives.map((representative) => (
              <RelationshipBranchRow key={representative.id} branch={representative} depth={depth + 1} />
            ))}
          </ul>
        </>
      )}
    </li>
  );
}

function AscendantDiagram({ branches, spouseShare, hasParentPair }: {
  branches: RelationshipBranch[];
  spouseShare: number;
  hasParentPair: boolean;
}) {
  if (branches.length === 1) {
    return (
      <div className="flex w-max items-start">
        <HeirNode label={branches[0].label} legalShare={branches[0].legalShare} />
        <span aria-hidden="true" className="mt-4 w-9 border-t border-gray-400" />
        <DecedentAndSpouse spouseShare={spouseShare} />
      </div>
    );
  }

  return (
    <div className="flex w-max items-start">
      {hasParentPair ? (
        <div className="mr-5 flex flex-col items-center">
          <HeirNode label={branches[0].label} legalShare={branches[0].legalShare} />
          <span aria-hidden="true" className="relative flex h-6 w-full justify-center">
            <span className="w-1.5 border-x border-gray-500" />
            <span className="absolute -right-5 left-1/2 top-3 border-t border-gray-400" />
          </span>
          <HeirNode label={branches[1].label} legalShare={branches[1].legalShare} />
        </div>
      ) : (
        <>
          <ul aria-label="親・祖父母">
            {branches.map(({ id, label, legalShare }) => (
              <li key={id} className={PARENT_BRANCH}><HeirNode label={label} legalShare={legalShare} /></li>
            ))}
          </ul>
          <span aria-hidden="true" className="mt-4 w-5 border-t border-gray-400" />
        </>
      )}
      <div className={hasParentPair ? 'mt-7' : undefined}>
        <DecedentAndSpouse spouseShare={spouseShare} />
      </div>
    </div>
  );
}

function SiblingDiagram({ branches, spouseShare }: { branches: RelationshipBranch[]; spouseShare: number }) {
  return (
    <div className="grid w-max grid-cols-[auto_auto] items-start">
      <div className="relative col-start-2 w-max pb-2 pl-4 before:absolute before:bottom-0 before:left-0 before:h-6 before:border-l before:border-gray-400 after:absolute after:bottom-6 after:left-0 after:w-4 after:border-t after:border-gray-400">
        <DecedentAndSpouse spouseShare={spouseShare} spouseAbove />
      </div>
      <div className="col-start-1 row-start-2 flex items-center">
        <span className={`${NODE} border-gray-300 bg-gray-100 text-gray-700`}>
          {branches.some((branch) => branch.isHalfSibling) ? '被相続人の親' : '共通の親'}
        </span>
        <span aria-hidden="true" className="w-5 border-t border-gray-400" />
      </div>
      <ul aria-label="兄弟姉妹" className="relative col-start-2 row-start-2 before:absolute before:left-0 before:top-0 before:h-4 before:border-l before:border-gray-400">
        {branches.map((branch) => <RelationshipBranchRow key={branch.id} branch={branch} />)}
      </ul>
    </div>
  );
}

function RelationshipTree({ composition, rank }: { composition: HeirComposition; rank: number }) {
  const { hasSpouse, selectedRank } = composition;
  const { spouse: spouseShare, others: othersRatio } = getLegalShareRatios(hasSpouse, rank);
  const branches = getBranches(composition, othersRatio);
  if (branches.length === 0) {
    return <div className="w-max"><DecedentAndSpouse spouseShare={spouseShare} /></div>;
  }
  if (selectedRank === 'rank2') {
    const hasParentPair = branches.length === 2
      && composition.rank2Ascendants.filter(({ type, isDeceased }) => type === 'parent' && !isDeceased).length === 2;
    return <AscendantDiagram branches={branches} spouseShare={spouseShare} hasParentPair={hasParentPair} />;
  }
  if (selectedRank === 'rank3') {
    return <SiblingDiagram branches={branches} spouseShare={spouseShare} />;
  }

  // 子が複数いる場合、見本では左からの線が最初の枝と次の枝の間につながる。
  const joinBetweenChildren = branches.length > 1 && !branches.some((branch) => branch.isDeceased);
  const alignFirstChildWithCouple = hasSpouse && !joinBetweenChildren;

  return (
    <div className="flex w-max items-start">
      <div className={joinBetweenChildren && !hasSpouse ? 'mt-7' : undefined}>
        <DecedentAndSpouse spouseShare={spouseShare} branchesFromCouple={hasSpouse} />
      </div>
      <div className={`relative pl-5 ${alignFirstChildWithCouple ? 'pt-7' : ''}`}>
        <span
          aria-hidden="true"
          className={`absolute left-0 w-5 border-t border-gray-400 ${hasSpouse || joinBetweenChildren ? 'top-11' : 'top-4'}`}
        />
        <ul aria-label="子">
          {branches.map((branch) => <RelationshipBranchRow key={branch.id} branch={branch} />)}
        </ul>
      </div>
    </div>
  );
}

export function HeirRelationshipDiagram({ composition }: { composition: HeirComposition }) {
  const { rank, totalHeirsCount } = getHeirInfo(composition);
  return (
    <section aria-label="相続関係図" className="flex min-w-0 flex-col rounded-xl border border-gray-200 bg-white text-sm shadow-sm">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pb-3 pt-4 md:px-6 md:pt-6">
        <SectionHeader icon={Network} title="相続関係図" className="mb-0" />
        <span aria-live="polite" className="text-xs tabular-nums text-gray-600">
          {totalHeirsCount > 0 ? `相続人 ${totalHeirsCount}人` : '相続人が設定されていません'}
        </span>
      </div>
      <div
        role="group"
        aria-label="相続関係図の表示範囲"
        tabIndex={0}
        className="heir-relationship-canvas flex max-h-72 overflow-auto rounded-b-xl border-t border-gray-200 bg-slate-50 p-4 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-green-700 md:p-5"
      >
        <div className="m-auto w-max shrink-0">
          <RelationshipTree composition={composition} rank={rank} />
        </div>
      </div>
    </section>
  );
}
