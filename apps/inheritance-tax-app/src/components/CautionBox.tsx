import React, { useId, useState } from 'react';
import AlertTriangle from 'lucide-react/icons/alert-triangle';
import ChevronDown from 'lucide-react/icons/chevron-down';

interface CautionBoxProps {
  items: readonly string[];
  className?: string;
}

/** 計算の前提・注意。入力の邪魔にならないよう畳んでおき、押すと開く */
export const CautionBox: React.FC<CautionBoxProps> = ({ items, className = '' }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const contentId = useId();

  return (
    <div className={`bg-yellow-50 border-l-4 border-yellow-400 rounded-r-lg px-4 py-2 ${className}`.trim()}>
      <button
        type="button"
        className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-600 focus-visible:ring-offset-2 focus-visible:ring-offset-yellow-50"
        aria-expanded={isExpanded}
        aria-controls={contentId}
        onClick={() => setIsExpanded(current => !current)}
      >
        <AlertTriangle className="h-4 w-4 flex-shrink-0 text-yellow-600" aria-hidden="true" />
        <span className="font-bold text-yellow-800">ご注意</span>
        <span className="ml-auto text-xs font-medium text-yellow-800">
          {isExpanded ? '閉じる' : `${items.length}項目を見る`}
        </span>
        <ChevronDown
          className={`h-4 w-4 flex-shrink-0 text-yellow-700 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      <ul id={contentId} hidden={!isExpanded} className="mb-2 mt-1 list-outside list-disc space-y-1 pl-5 text-sm text-yellow-800">
        {items.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </div>
  );
};
