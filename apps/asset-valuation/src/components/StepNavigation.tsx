import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';

interface Props {
  onBack?: () => void;
  onNext?: () => void;
  onGoToStep1: () => void;
  nextDisabled?: boolean;
  nextLabel?: string;
  nextIcon?: React.ReactNode;
  /** 主役のボタンが別にある画面で、枠線だけの控えめな見た目にする */
  nextSecondary?: boolean;
  /** 次へ進めない理由など、ボタンの横に出す短い案内 */
  hint?: string | null;
}

/**
 * ステップ下端の操作列。表が長くても「次へ」を探しに行かなくて済むよう、
 * 画面の下端に固定する（印刷には出さない）。
 */
export function StepNavigation({
  onBack,
  onNext,
  onGoToStep1,
  nextDisabled = false,
  nextLabel = '次へ',
  nextIcon,
  nextSecondary = false,
  hint,
}: Props) {
  return (
    <div className="sticky bottom-0 z-30 -mx-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur print:hidden">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onGoToStep1}
          className="flex min-h-11 items-center gap-1 rounded-md border border-gray-200 px-3 py-2 text-sm text-gray-600 transition-colors hover:bg-gray-50 hover:text-gray-800 cursor-pointer"
        >
          <RotateCcw size={14} className="hidden sm:block" aria-hidden="true" /> Step 1に戻る
        </button>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-11 items-center gap-1 rounded-md border border-gray-300 px-3 py-2 text-sm transition-colors hover:bg-gray-50 cursor-pointer"
          >
            <ChevronLeft size={16} aria-hidden="true" /> 戻る
          </button>
        )}
      </div>
      <div className="ml-auto flex min-w-0 items-center gap-3">
        {hint && (
          <p id="step-nav-hint" role="status" className="min-w-0 text-right text-xs text-gray-600">
            {hint}
          </p>
        )}
        {onNext && (
          <button
            type="button"
            onClick={onNext}
            disabled={nextDisabled}
            aria-describedby={hint ? 'step-nav-hint' : undefined}
            className={`flex min-h-11 shrink-0 items-center gap-1 rounded-md px-4 py-2 text-sm font-medium sm:px-6 transition-colors ${
              nextDisabled
                ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                : nextSecondary
                  ? 'border border-gray-300 text-gray-800 hover:bg-gray-50 cursor-pointer'
                  : 'bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer'
            }`}
          >
            {nextLabel} {nextIcon ?? <ChevronRight size={16} aria-hidden="true" />}
          </button>
        )}
      </div>
    </div>
  );
}
