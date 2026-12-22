import React from 'react';
import Heart from 'lucide-react/icons/heart';
import type { SpouseAcquisitionMode } from '../../types';
import { formatCurrency } from '../../utils';
import { SectionHeader } from '../SectionHeader';
import { CARD, INPUT_FOCUS, TOGGLE_BTN_ACTIVE, TOGGLE_BTN_INACTIVE } from '../tableStyles';

const MODE_OPTIONS = [
  {
    mode: 'legal' as const,
    label: '法定相続分どおり',
    description: '配偶者が法定相続分に従って取得',
  },
  {
    mode: 'limit160m' as const,
    label: '1億6,000万円まで',
    description: '配偶者の税額軽減の上限額まで取得',
  },
  {
    mode: 'custom' as const,
    label: '任意の値を入力',
    description: '配偶者の取得額を金額または割合で指定',
  },
] as const;

const UNIT_OPTIONS = [
  { unit: 'amount' as const, label: '万円' },
  { unit: 'percent' as const, label: '％' },
] as const;

interface SpouseAcquisitionSettingsProps {
  value: SpouseAcquisitionMode;
  onChange: (value: SpouseAcquisitionMode) => void;
  hasSpouse: boolean;
}

export const SpouseAcquisitionSettings: React.FC<SpouseAcquisitionSettingsProps> = ({
  value,
  onChange,
  hasSpouse,
}) => {
  if (!hasSpouse) return null;

  const currentUnit = value.mode === 'custom' ? value.unit : 'amount';

  return (
    <div className={CARD}>
      <SectionHeader icon={Heart} title="配偶者の取得割合" />

      <fieldset className="space-y-1 border-0">
        <legend className="sr-only">配偶者の取得割合モード</legend>
        {MODE_OPTIONS.map((opt) => (
          <label key={opt.mode} className="flex items-start gap-2 cursor-pointer min-h-11 py-1 rounded-lg hover:bg-green-50/60">
            <input
              type="radio"
              name="spouseMode"
              checked={value.mode === opt.mode}
              onChange={() => {
                if (opt.mode === 'custom') {
                  onChange({ mode: 'custom', value: 0, unit: currentUnit });
                } else {
                  onChange({ mode: opt.mode });
                }
              }}
              className="w-4 h-4 mt-1.5 flex-shrink-0 accent-green-600"
            />
            <div>
              <span className="text-sm font-medium text-gray-800">{opt.label}</span>
              <p className="text-xs text-gray-500">{opt.description}</p>
            </div>
          </label>
        ))}
      </fieldset>

      {value.mode === 'custom' && (
        <div className="mt-4 ml-6">
          <div className="flex items-center gap-2 mb-3">
            {UNIT_OPTIONS.map(({ unit, label }) => (
              <button
                key={unit}
                type="button"
                onClick={() => onChange({ mode: 'custom', value: 0, unit })}
                aria-pressed={value.unit === unit}
                aria-label={unit === 'amount' ? '金額（万円）で指定' : '割合（％）で指定'}
                className={value.unit === unit ? TOGGLE_BTN_ACTIVE : TOGGLE_BTN_INACTIVE}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <input
              type="number"
              aria-label={value.unit === 'percent' ? '配偶者の取得割合（％）' : '配偶者の取得額（万円）'}
              value={value.value || ''}
              onChange={(e) =>
                onChange({ mode: 'custom', value: Number(e.target.value) || 0, unit: value.unit })
              }
              min={0}
              max={value.unit === 'percent' ? 100 : undefined}
              step={value.unit === 'percent' ? 1 : 100}
              onWheel={e => e.currentTarget.blur()}
              className={`w-48 px-3 py-1.5 border border-gray-300 rounded-lg ${INPUT_FOCUS} text-right`}
              placeholder={value.unit === 'percent' ? '割合を入力' : '金額を入力'}
            />
            <span className="text-gray-600 text-sm">
              {value.unit === 'percent' ? '％' : '万円'}
            </span>
          </div>
          {value.value > 0 && value.unit === 'amount' && (
            <p className="mt-1 text-xs text-green-700">
              {formatCurrency(value.value)}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
