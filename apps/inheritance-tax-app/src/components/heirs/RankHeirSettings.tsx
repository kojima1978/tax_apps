import React, { memo } from 'react';
import type { HeirComposition } from '../../types';
import { setHeirDeceased, setPrimaryHeirCount, setRepresentativeCount } from '../../utils/heirComposition';
import { CountStepper } from '../CountStepper';
import type { RankConfig } from './rankConfig';

interface RankHeirSettingsProps {
    composition: HeirComposition;
    onChange: (composition: HeirComposition) => void;
    config: RankConfig;
}

export const RankHeirSettings: React.FC<RankHeirSettingsProps> = memo(({ composition, onChange, config }) => {
    const { rankKey, selectedRank, primaryType, representativeType, primaryLabel, representativeLabel } = config;
    if (composition.selectedRank !== selectedRank) return null;

    const heirs = composition[rankKey];

    return (
        <section aria-label={`${primaryLabel}の人数`}>
            <CountStepper
                label={`${primaryLabel}の人数`}
                ariaLabel={primaryLabel}
                value={heirs.length}
                min={1}
                onChange={(count) => onChange(setPrimaryHeirCount(composition, rankKey, primaryType, count))}
            />
            <ul className="mt-3 divide-y divide-gray-200 border-y border-gray-200">
                {heirs.map((heir, index) => {
                    const name = `${primaryLabel}${index + 1}`;
                    return (
                        <li key={heir.id} className="flex min-h-11 flex-wrap items-center gap-x-5 gap-y-1 py-0.5 text-sm">
                            <span className="min-w-20 font-medium text-gray-800">{name}</span>
                            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-gray-700">
                                <input
                                    type="checkbox"
                                    checked={heir.isDeceased ?? false}
                                    onChange={(e) => onChange(setHeirDeceased(composition, rankKey, heir.id, e.target.checked, representativeType))}
                                    className="h-4 w-4 accent-green-700"
                                    aria-label={`${name}は亡くなっている`}
                                />
                                亡くなっている
                            </label>
                            {heir.isDeceased && (
                                <CountStepper
                                    label={representativeLabel}
                                    ariaLabel={`${name}の${representativeLabel}`}
                                    value={heir.representatives?.length ?? 0}
                                    min={1}
                                    onChange={(count) => onChange(setRepresentativeCount(composition, rankKey, heir.id, representativeType, count))}
                                />
                            )}
                        </li>
                    );
                })}
            </ul>
            <p className="mt-2 text-xs text-gray-600">
                亡くなっている{primaryLabel}は、{representativeLabel}が代わりに相続します。{representativeLabel}がいなければ、人数に含めないでください。
            </p>
        </section>
    );
});

RankHeirSettings.displayName = 'RankHeirSettings';
