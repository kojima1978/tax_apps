import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { retirementMark } from '@/shared/staff-retirement/retirement';
import { buildPickerSections, readRecentIds, rememberRecent } from '@/shared/staff-directory/assignee';
import { STAFF_DIRECTORY_PAGE } from '@/shared/staff-directory/StaffPickerDialog';
import { useOperator, type Operator } from '@/shared/staff-directory/operator';
import { flattenPickerSections } from '@/utils/powerOfAttorney/staffOptions';
import { inputClass } from './FormFields';

const NO_PEOPLE: Operator[] = [];

/**
 * 社員台帳から1人選ぶコンボボックス（復代理人・使者）。
 * 欄を押すと下に一覧が開き、打てば名前・よみ・部署で絞れる。↑↓で移ってEnterで決める。
 * 何も打たないときは「自分」「最近選んだ人」、そのあと部署ごとの見出しつきで並ぶ。
 */
export const StaffCombobox = ({
  label,
  currentId,
  currentName,
  onPick,
  clearLabel,
}: {
  label: string;
  currentId: number | null;
  currentName: string | null;
  onPick: (person: Operator | null) => void;
  clearLabel: string;
}) => {
  const { operators, status, selected: me } = useOperator();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [recentIds, setRecentIds] = useState(readRecentIds);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (index: number) => `${baseId}-opt-${index}`;

  const usable = status === 'ok' || status === 'cached';
  const people = usable ? operators : NO_PEOPLE;
  const meId = me?.id ?? null;
  const options = useMemo(
    () =>
      flattenPickerSections(
        buildPickerSections(people, {
          query,
          directoryIdOf: (p) => p.id,
          quick: { meId, recentIds, meLabel: '自分（画面右上の操作者）' },
        }),
      ),
    [people, query, meId, recentIds],
  );

  const openList = () => {
    if (open) return;
    setQuery('');
    setActive(Math.max(0, options.findIndex((o) => o.person.id === currentId)));
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const pick = (person: Operator) => {
    if (person.id === null) return;
    rememberRecent(person.id);
    setRecentIds(readRecentIds());
    onPick(person);
    close();
  };
  const moveTo = (index: number) => {
    setActive(index);
    document.getElementById(optionId(index))?.scrollIntoView({ block: 'nearest' });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return openList();
      if (options.length === 0) return;
      const next = e.key === 'ArrowDown' ? Math.min(active + 1, options.length - 1) : Math.max(active - 1, 0);
      moveTo(next);
    } else if (e.key === 'Enter') {
      if (!open) return;
      e.preventDefault();
      const option = options[active] ?? options[0];
      if (option) pick(option.person);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      close();
    }
  };

  const shown = open ? query : currentName ?? '';
  const activeOption = open ? options[active] : undefined;

  return (
    <div className="space-y-1">
      {/* 見出し（〇〇（社員台帳から））と同じ語になるので、画面には出さず読み上げにだけ使う */}
      <label htmlFor={`${baseId}-input`} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={`${baseId}-input`}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeOption ? optionId(active) : undefined}
          autoComplete="off"
          className={`${inputClass} pr-16`}
          value={shown}
          placeholder={open ? (currentName ? `${currentName}（打って探す）` : '名前・よみ・部署で探す') : '社員を選ぶ'}
          onFocus={openList}
          onClick={openList}
          onBlur={close}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
        <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
          {currentId !== null && !open && (
            <button
              type="button"
              onClick={() => onPick(null)}
              className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 dark:hover:text-slate-100"
              aria-label={clearLabel}
              title={clearLabel}
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            // 押しても欄のフォーカスを奪わない（奪うと blur で閉じてすぐ開き直す）
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => (open ? close() : inputRef.current?.focus())}
            className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-600"
            aria-label={open ? '一覧を閉じる' : '一覧を開く'}
          >
            <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {open && (
          <div
            className="absolute z-30 mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 shadow-lg"
            // 一覧の中を押しても欄のフォーカスを保つ（blur で閉じない）
            onMouseDown={(e) => e.preventDefault()}
          >
            {status === 'loading' && <p className="px-3 py-3 text-sm text-slate-500">社員台帳を読み込み中…</p>}
            {status === 'fallback' && <p className="px-3 py-3 text-sm text-amber-800 dark:text-amber-400">社員台帳に接続できないため、社員を選べません。</p>}
            {status === 'cached' && (
              <p className="px-3 py-2 text-xs text-amber-800 dark:text-amber-400 border-b border-slate-200 dark:border-slate-600">
                社員台帳に接続できないため、最後に取得した名簿の控えから選べます。
              </p>
            )}
            {usable && options.length === 0 && (
              <p className="px-3 py-3 text-sm text-slate-500">「{query}」に当たる人はいません。</p>
            )}
            {usable && options.length > 0 && (
              <ul ref={listRef} id={listId} role="listbox" aria-label={label} className="max-h-72 overflow-y-auto py-1">
                {options.map((option, index) => {
                  const p = option.person;
                  const chosen = p.id === currentId;
                  const mark = retirementMark(p.retiredOn);
                  return (
                    <li key={`${option.sectionLabel}-${p.id}`} role="presentation">
                      {option.heading && (
                        <div role="presentation" className="px-3 pt-2 pb-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {option.sectionLabel}
                        </div>
                      )}
                      <div
                        id={optionId(index)}
                        role="option"
                        aria-selected={index === active}
                        onMouseEnter={() => setActive(index)}
                        onClick={() => pick(p)}
                        className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-sm ${
                          index === active ? 'bg-emerald-50 dark:bg-slate-700' : ''
                        } ${chosen ? 'font-semibold text-emerald-900 dark:text-emerald-300' : 'text-slate-800 dark:text-slate-100'}`}
                      >
                        <span>
                          {p.fullName}
                          {chosen && <span className="ml-2 text-xs font-normal text-emerald-700 dark:text-emerald-400">選択中</span>}
                          {mark && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-normal text-amber-900">{mark}</span>}
                        </span>
                        {option.showDepartment && p.departmentName && (
                          <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{p.departmentName}</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="border-t border-slate-200 dark:border-slate-600 px-3 py-1.5">
              <a href={STAFF_DIRECTORY_PAGE} target="_blank" rel="noopener" className="text-xs text-blue-700 dark:text-blue-400 hover:underline">
                一覧に居ない人は社員台帳で登録 ↗
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
