import React, { memo } from 'react';
import type { HeirComposition } from '../../types';
import { RadioGroup } from '../RadioGroup';

interface SpouseSettingsProps {
    composition: HeirComposition;
    onChange: (composition: HeirComposition) => void;
}

const SPOUSE_OPTIONS = [
    { value: true, label: 'あり' },
    { value: false, label: 'なし' },
] as const;

export const SpouseSettings: React.FC<SpouseSettingsProps> = memo(({ composition, onChange }) => (
    <RadioGroup<boolean>
        name="spouse"
        legend="配偶者"
        options={SPOUSE_OPTIONS}
        selected={composition.hasSpouse}
        onSelect={(value) => onChange({ ...composition, hasSpouse: value })}
        columnsClass="grid-cols-2"
    />
));

SpouseSettings.displayName = 'SpouseSettings';
