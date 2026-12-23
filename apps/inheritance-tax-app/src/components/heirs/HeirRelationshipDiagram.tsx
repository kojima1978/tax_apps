import type { HeirComposition } from '../../types';
import { getHeirInfo } from '../../utils/heirUtils';
import { RANK1_CONFIG, RANK3_CONFIG } from './rankConfig';

const NODE = 'inline-flex min-h-8 min-w-0 flex-wrap items-center gap-x-2 rounded-md border px-2 py-1 leading-5';
const HEIR_NODE = `${NODE} border-green-200 bg-white text-green-900`;

interface RelationshipBranch {
  id: string;
  label: string;
  isDeceased?: boolean;
  representatives?: string;
}

function getBranches(composition: HeirComposition): RelationshipBranch[] {
  switch (composition.selectedRank) {
    case 'none':
      return [];
    case 'rank2':
      return (['parent', 'grandparent'] as const).flatMap((type) => {
        const count = composition.rank2Ascendants.filter((heir) => heir.type === type).length;
        if (count === 0) return [];
        const label = type === 'parent' ? '親' : '祖父母';
        return [{ id: type, label: `${label} ${count}人` }];
      });
    case 'rank1':
    case 'rank3': {
      const config = composition.selectedRank === 'rank1' ? RANK1_CONFIG : RANK3_CONFIG;
      return composition[config.rankKey].map((heir, index) => {
        const count = heir.isDeceased ? heir.representatives?.length ?? 0 : 0;
        return {
          id: heir.id,
          label: `${config.primaryLabel}${index + 1}`,
          isDeceased: heir.isDeceased,
          representatives: count > 0 ? `${config.representativeLabel} ${count}人` : undefined,
        };
      });
    }
  }
}

export function HeirRelationshipDiagram({ composition }: { composition: HeirComposition }) {
  const branches = getBranches(composition);
  const { totalHeirsCount } = getHeirInfo(composition);
  const hasBranches = branches.length > 0;
  const branchesFromCouple = composition.hasSpouse && composition.selectedRank === 'rank1';

  return (
    <section aria-label="相続関係図" className="no-print mt-5 hidden rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm lg:block">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="font-semibold text-gray-900">相続関係図</h3>
        <span className="text-xs text-gray-600">
          {totalHeirsCount > 0 ? `相続人 ${totalHeirsCount}人` : '相続人が設定されていません'}
        </span>
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start">
        <div className="grid justify-items-center">
          <span className={`${NODE} w-full justify-center whitespace-nowrap border-gray-800 bg-gray-800 font-semibold text-white`}>
            被相続人
          </span>
          {composition.hasSpouse && (
            <>
              <span aria-hidden="true" className="relative flex h-6 w-full justify-center">
                <span className="w-1.5 border-x border-gray-500" />
                {branchesFromCouple && <span className="absolute left-1/2 right-0 top-3 border-t border-gray-400" />}
              </span>
              <span className={`${HEIR_NODE} w-full justify-center whitespace-nowrap`}>配偶者</span>
            </>
          )}
        </div>
        {hasBranches && (
          <div className={`relative pl-5 ${branchesFromCouple ? 'pt-7' : ''}`}>
            <span
              aria-hidden="true"
              className={`absolute left-0 w-5 border-t border-gray-400 ${branchesFromCouple ? 'top-11' : 'top-4'}`}
            />
            <ul>
              {branches.map((branch) => (
                <li key={branch.id} className="relative flex items-start pb-2 pl-4 last:pb-0 before:absolute before:inset-y-0 before:left-0 before:border-l before:border-gray-400 first:before:top-4 last:before:bottom-auto last:before:h-4 first:last:before:hidden after:absolute after:left-0 after:top-4 after:w-4 after:border-t after:border-gray-400">
                  <span className={branch.isDeceased ? `${NODE} border-gray-300 bg-gray-100 text-gray-700` : HEIR_NODE}>
                    {branch.label}
                    {branch.isDeceased && <span className="text-xs">死亡</span>}
                  </span>
                  {branch.representatives && (
                    <>
                      <span aria-hidden="true" className="mt-4 w-3 shrink-0 border-t border-gray-400" />
                      <span className={HEIR_NODE}>
                        {branch.representatives}
                        <span className="text-xs">代襲相続</span>
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
