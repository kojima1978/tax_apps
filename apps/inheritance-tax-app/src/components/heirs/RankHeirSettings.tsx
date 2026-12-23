import React, { memo } from 'react';
import type { HeirComposition } from '../../types';
import { setHalfSibling, setHeirDeceased, setPrimaryHeirCount, setRepresentativeCount } from '../../utils/heirComposition';
import { getBranchRelationLabel, getHeirBranches, type HeirBranch } from '../../utils/heirUtils';
import { CountStepper } from '../CountStepper';
import type { RankConfig } from './rankConfig';

interface RankHeirSettingsProps {
    composition: HeirComposition;
    onChange: (composition: HeirComposition) => void;
    config: RankConfig;
}

export const RankHeirSettings: React.FC<RankHeirSettingsProps> = memo(({ composition, onChange, config }) => {
    const { rankKey, selectedRank, primaryType, representativeType, primaryLabel } = config;
    if (composition.selectedRank !== selectedRank) return null;

    const heirs = composition[rankKey];
    const allowsFurtherRepresentation = selectedRank === 'rank1';

    function renderHeirs(branches: HeirBranch[], nested = false): React.JSX.Element {
        return (
            <ul className={nested ? 'ml-2 border-l border-gray-200 pl-3' : 'mt-3 divide-y divide-gray-200 border-y border-gray-200'}>
                {branches.map(({ heir, label, generation, representatives }) => {
                    const nextRelation = getBranchRelationLabel(selectedRank, generation + 1);
                    return (
                        <li key={heir.id} className="py-0.5 text-sm">
                            <div className="flex min-h-11 flex-wrap items-center gap-x-4">
                                <span className="min-w-16 font-medium text-gray-800">{label}</span>
                                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-gray-700">
                                    <input
                                        type="checkbox"
                                        checked={heir.isDeceased ?? false}
                                        onChange={(e) => onChange(setHeirDeceased(composition, rankKey, heir.id, e.target.checked, representativeType))}
                                        className="h-4 w-4 accent-green-700"
                                        aria-label={`${label}は亡くなっている`}
                                    />
                                    亡くなっている
                                </label>
                                {selectedRank === 'rank3' && (
                                    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-gray-700">
                                        <input
                                            type="checkbox"
                                            checked={heir.isHalfSibling ?? false}
                                            onChange={(e) => onChange(setHalfSibling(composition, heir.id, e.target.checked))}
                                            className="h-4 w-4 accent-green-700"
                                            aria-label={`${label}は父母の一方のみが同じ`}
                                        />
                                        父母の一方のみが同じ
                                    </label>
                                )}
                            </div>
                            {heir.isDeceased && (
                                <div className="mb-2 space-y-2">
                                    <CountStepper
                                        label={`${nextRelation}の人数`}
                                        ariaLabel={`${label}の${nextRelation}`}
                                        value={representatives.length}
                                        min={0}
                                        onChange={(count) => onChange(setRepresentativeCount(composition, rankKey, heir.id, representativeType, count))}
                                    />
                                    {allowsFurtherRepresentation && representatives.length > 0 && renderHeirs(representatives, true)}
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
        );
    }

    return (
        <section aria-label={`${primaryLabel}の人数`}>
            <CountStepper
                label={`${primaryLabel}の人数`}
                ariaLabel={primaryLabel}
                value={heirs.length}
                min={1}
                onChange={(count) => onChange(setPrimaryHeirCount(composition, rankKey, primaryType, count))}
            />
            {renderHeirs(getHeirBranches(heirs, selectedRank))}
            <p className="mt-2 text-xs text-gray-600">
                {allowsFurtherRepresentation
                    ? '被相続人より先に亡くなった子・孫には、その子の人数を入力してください。代襲者がいない場合は0人にします。'
                    : '被相続人より先に亡くなった兄弟姉妹には、相続する甥姪の人数を入力してください。いない場合は0人にします。'}
            </p>
        </section>
    );
});

RankHeirSettings.displayName = 'RankHeirSettings';
