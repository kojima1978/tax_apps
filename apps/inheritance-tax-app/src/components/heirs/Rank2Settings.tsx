import React, { memo } from 'react';
import type { HeirComposition } from '../../types';
import { setAscendantCount } from '../../utils/heirComposition';
import { CountStepper } from '../CountStepper';

interface Rank2SettingsProps {
    composition: HeirComposition;
    onChange: (composition: HeirComposition) => void;
}

export const Rank2Settings: React.FC<Rank2SettingsProps> = memo(({ composition, onChange }) => {
    if (composition.selectedRank !== 'rank2') return null;

    const count = composition.rank2Ascendants.filter((heir) => heir.type === 'parent').length;

    return (
        <CountStepper
            label="親"
            value={count}
            min={composition.rank2Ascendants.length > count ? 0 : 1}
            onChange={(next) => onChange(setAscendantCount(composition, 'parent', next))}
        />
    );
});

Rank2Settings.displayName = 'Rank2Settings';
