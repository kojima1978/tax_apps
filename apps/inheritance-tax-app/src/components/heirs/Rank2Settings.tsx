import React, { memo } from 'react';
import type { HeirComposition } from '../../types';
import { setAscendantCount } from '../../utils/heirComposition';
import { CountStepper } from '../CountStepper';

const ASCENDANTS = [
    { type: 'parent', label: '親' },
    { type: 'grandparent', label: '祖父母' },
] as const;

interface Rank2SettingsProps {
    composition: HeirComposition;
    onChange: (composition: HeirComposition) => void;
}

export const Rank2Settings: React.FC<Rank2SettingsProps> = memo(({ composition, onChange }) => {
    if (composition.selectedRank !== 'rank2') return null;

    const total = composition.rank2Ascendants.length;

    return (
        <section aria-label="親・祖父母の人数">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                {ASCENDANTS.map(({ type, label }) => {
                    const count = composition.rank2Ascendants.filter(h => h.type === type).length;
                    return (
                        <CountStepper
                            key={type}
                            label={label}
                            value={count}
                            // 2つ合わせて1人は残す
                            min={total - count > 0 ? 0 : 1}
                            onChange={(next) => onChange(setAscendantCount(composition, type, next))}
                        />
                    );
                })}
            </div>
            <p className="mt-3 text-xs text-gray-600">
                祖父母が相続人になるのは、親が2人とも亡くなっているときです。
            </p>
        </section>
    );
});

Rank2Settings.displayName = 'Rank2Settings';
