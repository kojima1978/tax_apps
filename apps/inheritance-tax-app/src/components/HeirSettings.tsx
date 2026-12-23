import React, { memo } from 'react';
import Users from 'lucide-react/icons/users';
import type { HeirComposition } from '../types';
import { selectHeirRank } from '../utils/heirComposition';
import { SectionHeader } from './SectionHeader';
import { RadioGroup } from './RadioGroup';
import { HeirRelationshipDiagram } from './heirs/HeirRelationshipDiagram';
import { SpouseSettings } from './heirs/SpouseSettings';
import { Rank2Settings } from './heirs/Rank2Settings';
import { RankHeirSettings } from './heirs/RankHeirSettings';
import { RANK1_CONFIG, RANK3_CONFIG } from './heirs/rankConfig';
import { CARD } from './tableStyles';

const RANK_OPTIONS = [
  { value: 'none', label: 'なし', description: '配偶者のみ' },
  { value: 'rank1', label: '子', description: '第1順位' },
  { value: 'rank2', label: '親', description: '第2順位' },
  { value: 'rank3', label: '兄弟姉妹', description: '第3順位・2割加算' },
] as const;

interface HeirSettingsProps {
  composition: HeirComposition;
  onChange: (composition: HeirComposition) => void;
  hasError?: boolean;
}

export const HeirSettings: React.FC<HeirSettingsProps> = memo(({ composition, onChange, hasError }) => (
  <div className="heir-settings no-print">
    <div className="heir-settings-layout grid gap-4">
      <div className={`${CARD} min-w-0 ${hasError ? 'ring-2 ring-red-400' : ''}`}>
        <SectionHeader icon={Users} title="相続人の構成" />

        <SpouseSettings composition={composition} onChange={onChange} />

        <RadioGroup<HeirComposition['selectedRank']>
          name="rank"
          legend="配偶者以外の相続人"
          options={RANK_OPTIONS}
          selected={composition.selectedRank}
          onSelect={(rank) => onChange(selectHeirRank(composition, rank))}
          columnsClass="grid-cols-2"
        />

        <RankHeirSettings composition={composition} onChange={onChange} config={RANK1_CONFIG} />
        <Rank2Settings composition={composition} onChange={onChange} />
        <RankHeirSettings composition={composition} onChange={onChange} config={RANK3_CONFIG} />
      </div>

      <HeirRelationshipDiagram composition={composition} />
    </div>
  </div>
));

HeirSettings.displayName = 'HeirSettings';
