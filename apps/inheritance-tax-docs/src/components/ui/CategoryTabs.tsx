import type { EditableCategory } from '@/constants';

type Props = {
  categories: EditableCategory[];
  selectedId: string;
  onSelect: (id: string) => void;
  id: string;
};

/** タグ型のタブ。矢印キー・Home・Endでもカテゴリを切り替えられる。 */
export const CategoryTabs = ({ categories, selectedId, onSelect, id }: Props) => {
  const tabs = [
    { id: 'all', name: 'すべての書類', disabled: false, remaining: null },
    ...categories.map((category) => ({
      id: category.id,
      name: category.name,
      disabled: category.isDisabled,
      remaining: category.documents.filter((doc) => !doc.excluded && !doc.checked).length,
    })),
  ];

  return (
    <section className="mb-4 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 lg:mb-0 lg:self-start xl:sticky xl:top-[calc(var(--document-toolbar-height,240px)+12px)] xl:max-h-[calc(100vh-var(--document-toolbar-height,240px)-24px)] xl:overflow-y-auto" aria-label="カテゴリの選択">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-2 text-xs text-slate-600 dark:text-slate-300">
        <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">書類カテゴリ</h2>
        <span>未提出件数</span>
      </div>
      <div role="tablist" aria-label="書類カテゴリ" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${id}-tab-${tab.id}`}
            aria-selected={selectedId === tab.id}
            aria-controls={`${id}-panel`}
            tabIndex={selectedId === tab.id ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(event) => {
              let next: number;
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
              else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
              else if (event.key === 'Home') next = 0;
              else if (event.key === 'End') next = tabs.length - 1;
              else return;
              event.preventDefault();
              onSelect(tabs[next].id);
              const target = document.getElementById(`${id}-tab-${tabs[next].id}`);
              target?.focus({ preventScroll: true });
              target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }}
            className={`relative flex min-h-11 shrink-0 cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-lg border px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 lg:whitespace-normal ${selectedId === tab.id
              ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
              : 'border-transparent text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}
          >
            <span>{tab.name}{tab.disabled ? '（無効）' : ''}</span>
            {tab.remaining !== null && !tab.disabled ? (
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs tabular-nums ${selectedId === tab.id ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>
                <span className="sr-only">未提出 </span>{tab.remaining}<span className="sr-only">件</span>
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <p className="mt-2 px-2 text-xs text-slate-600 dark:text-slate-300 lg:hidden">左右にスクロールしてカテゴリを選べます</p>
    </section>
  );
};
