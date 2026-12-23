import React from 'react';
import { Header } from './Header';
import { ValidationErrorPanel } from './ValidationErrorPanel';
import { CalculateButton } from './CalculateButton';
import { StatusCard } from './StatusCard';

interface PageLayoutProps {
  printClassName?: string;
  topSection?: React.ReactNode;
  leftSection: React.ReactNode;
  rightSection?: React.ReactNode;
  middleSection?: React.ReactNode;
  validationErrors?: string[];
  hasAttempted?: boolean;
  keepCalculateButtonVisible?: boolean;
  onCalculate: () => void;
  belowButton?: React.ReactNode;
  resultRef: React.RefObject<HTMLDivElement | null>;
  resultSection: React.ReactNode;
  /** 表示中の結果が、今の入力で計算したものではない */
  isResultStale?: boolean;
}

export const PageLayout: React.FC<PageLayoutProps> = ({
  printClassName = '',
  topSection,
  leftSection,
  rightSection,
  middleSection,
  validationErrors = [],
  hasAttempted = false,
  keepCalculateButtonVisible = false,
  onCalculate,
  belowButton,
  resultRef,
  resultSection,
  isResultStale = false,
}) => {
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const hasErrors = validationErrors.length > 0;
    onCalculate();
    window.setTimeout(() => {
      // 入力に問題が無ければ、2回目以降の計算でも結果まで送る
      if (!hasErrors) {
        if (resultRef.current?.childElementCount) {
          resultRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }
      const target = document.querySelector<HTMLElement>(
        '[aria-invalid="true"], .ring-red-400 input:not(:disabled), .ring-red-400 select:not(:disabled)',
      );
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
  };

  return (
    <div className="inheritance-shell">
      <Header />
      <main
        id="main-content"
        className={`inheritance-main max-w-7xl w-full mx-auto px-3 md:px-4 py-4 md:py-8 ${printClassName}`.trim()}
      >
      {/* 入力欄で Enter を押しても計算できるよう form でまとめる。検証は画面側の文言で出す */}
      <form onSubmit={handleSubmit} noValidate>
        {topSection && <div className="mb-4 no-print md:mb-6">{topSection}</div>}
        <div className={`grid grid-cols-1 gap-4 mb-6 md:gap-6 md:mb-8 no-print ${rightSection ? 'lg:grid-cols-2' : ''}`}>
          <div className="space-y-4 md:space-y-6">{leftSection}</div>
          {rightSection && <div className="space-y-4 md:space-y-6">{rightSection}</div>}
        </div>

        {middleSection}

        <div className="no-print flow-root">
          <ValidationErrorPanel show={hasAttempted} errors={validationErrors} />
        </div>
        <div className={`mb-6 no-print md:mb-8 ${keepCalculateButtonVisible ? 'sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20' : ''}`}>
          <CalculateButton />
        </div>
      </form>

      {belowButton}

      <div ref={resultRef} role="region" aria-label="計算結果" aria-live="polite">
        {isResultStale && (
          <StatusCard
            variant="warning"
            compact
            title="入力が変更されています"
            description="下の結果は変更前の入力で計算したものです。「計算する」を押して再計算してください。"
            className="mb-4 no-print"
          />
        )}
        {resultSection}
      </div>
      </main>
    </div>
  );
};
