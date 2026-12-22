import Minus from 'lucide-react/icons/minus';
import Plus from 'lucide-react/icons/plus';
import { HEIR_COUNT_MAX } from '../utils/heirComposition';

interface CountStepperProps {
  label: string;
  /** 読み上げ用の名前（「子1の孫」のように誰の人数かまで入れる） */
  ariaLabel?: string;
  value: number;
  min: number;
  onChange: (value: number) => void;
}

const BUTTON = 'flex h-11 w-11 items-center justify-center text-green-800 transition-colors hover:bg-green-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-green-700 disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-transparent';

/** 人数を − ＋ で変える */
export const CountStepper: React.FC<CountStepperProps> = ({ label, ariaLabel = label, value, min, onChange }) => (
  <div className="flex items-center gap-3" role="group" aria-label={`${ariaLabel}の人数`}>
    <span className="text-sm font-medium text-gray-700">{label}</span>
    <div className="flex items-center rounded-lg border border-gray-300 bg-white">
      <button type="button" className={`${BUTTON} rounded-l-lg`} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`${ariaLabel}を1人減らす`}>
        <Minus className="h-4 w-4" aria-hidden="true" />
      </button>
      <output className="min-w-12 text-center text-base font-bold tabular-nums text-gray-900">{value}人</output>
      <button type="button" className={`${BUTTON} rounded-r-lg`} disabled={value >= HEIR_COUNT_MAX} onClick={() => onChange(value + 1)} aria-label={`${ariaLabel}を1人増やす`}>
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  </div>
);
