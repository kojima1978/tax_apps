import { STEPS } from '@/domain/types';
import type { StepId } from '@/domain/types';
import { Check } from 'lucide-react';

interface Props {
  currentStep: StepId;
  onStepClick: (step: StepId) => void;
  maxReachedStep: StepId;
  /**
   * 到達済みでもいまは開けないステップと、その理由。
   * 例: 下書きや JSON から復元した案件には CSV が無いので、カラムマッピングは開けない
   */
  unavailableSteps?: Partial<Record<StepId, string>>;
}

type StepState = 'current' | 'done' | 'reached' | 'locked';

/** 現在／済み／先まで進んだことがある／開けない の4つに分ける */
function stepState(
  step: StepId,
  currentStep: StepId,
  maxReachedStep: StepId,
  unavailableSteps: Partial<Record<StepId, string>>
): StepState {
  if (step === currentStep) return 'current';
  if (step > maxReachedStep || unavailableSteps[step]) return 'locked';
  return step < currentStep ? 'done' : 'reached';
}

const PILL_CLASS: Record<StepState, string> = {
  current: 'border-emerald-600 bg-emerald-600 text-white cursor-default',
  done: 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer',
  reached: 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50 cursor-pointer',
  locked: 'border-dashed border-slate-300 bg-slate-50 text-slate-400 cursor-not-allowed',
};

const BADGE_CLASS: Record<StepState, string> = {
  current: 'bg-white text-emerald-700',
  done: 'bg-emerald-600 text-white',
  reached: 'bg-emerald-100 text-emerald-800',
  locked: 'bg-slate-200 text-slate-500',
};

export function StepIndicator({
  currentStep,
  onStepClick,
  maxReachedStep,
  unavailableSteps = {},
}: Props) {
  const current = STEPS.find((step) => step.id === currentStep)!;
  const steps = STEPS.map((step) => {
    const state = stepState(step.id, currentStep, maxReachedStep, unavailableSteps);
    const reason = unavailableSteps[step.id];
    const ariaLabel = `${step.id}. ${step.label}${state === 'current' ? '（現在）' : ''}${
      state === 'locked' && reason ? `（${reason}）` : ''
    }`;
    return { ...step, state, reason, ariaLabel };
  });

  return (
    <nav aria-label="入力ステップ" className="mb-6 sm:mb-8">
      <div className="sm:hidden rounded-xl border border-emerald-200 bg-white px-4 py-3 shadow-sm">
        <div className="mb-2 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-emerald-700">
            ステップ {currentStep} / {STEPS.length}
          </span>
          <span className="min-w-0 truncate text-sm font-bold text-slate-800">
            {current.label}
          </span>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-valuenow={currentStep}
          aria-label={`全${STEPS.length}ステップ中${currentStep}ステップ目`}
        >
          <div
            className="h-full rounded-full bg-emerald-600 transition-[width] duration-200"
            style={{ width: `${(currentStep / STEPS.length) * 100}%` }}
          />
        </div>
        <div className="mt-3 flex justify-between gap-2">
          {steps.map((step) => (
            <button
              key={step.id}
              type="button"
              onClick={() => onStepClick(step.id)}
              disabled={step.state === 'current' || step.state === 'locked'}
              title={step.state === 'locked' ? step.reason : undefined}
              className={`flex h-11 min-w-11 items-center justify-center rounded-full border text-sm font-bold transition-colors ${PILL_CLASS[step.state]}`}
              aria-label={step.ariaLabel}
              aria-current={step.state === 'current' ? 'step' : undefined}
            >
              {step.state === 'done' ? <Check size={18} aria-hidden="true" /> : step.id}
            </button>
          ))}
        </div>
      </div>

      <ol className="hidden items-center justify-center gap-2 sm:flex">
        {steps.map((step, idx) => (
          <li key={step.id} className="flex items-center gap-2">
            {idx > 0 && (
              <div
                aria-hidden="true"
                className={`h-0.5 w-8 rounded-full ${
                  step.id <= currentStep ? 'bg-emerald-500' : 'bg-slate-200'
                }`}
              />
            )}
            <button
              type="button"
              onClick={() => onStepClick(step.id)}
              disabled={step.state === 'current' || step.state === 'locked'}
              title={step.state === 'locked' ? step.reason : undefined}
              aria-label={step.ariaLabel}
              aria-current={step.state === 'current' ? 'step' : undefined}
              className={`flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${PILL_CLASS[step.state]}`}
            >
              <span
                aria-hidden="true"
                className={`flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold ${BADGE_CLASS[step.state]}`}
              >
                {step.state === 'done' ? <Check size={13} strokeWidth={3} /> : step.id}
              </span>
              {step.label}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
