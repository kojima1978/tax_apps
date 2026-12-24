// 原本は tax_apps/shared/staff-directory/。写しを直さず原本を直して `bash shared/sync.sh` で配る
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { retirementMark } from '../staff-retirement/retirement';
import {
  buildPickerSections,
  companyOptions,
  departmentOptions,
  nextInGrid,
  peopleInCompany,
  peopleInDepartmentName,
  readRecentIds,
  rememberRecent,
  type FilterOption,
} from './assignee';
import { useOperator, type Operator } from './operator';

// 読み込み中・失敗のときの空の一覧。毎回 [] を作ると下の useMemo が描画のたびに作り直しになる
const NO_PEOPLE: Operator[] = [];

/** 人を足す・直す場所。名簿はここ1つで、各アプリには持たせない */
export const STAFF_DIRECTORY_PAGE = '/staff-directory/';

export type StaffPickerDialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** 一覧の上に出す説明（何のために選ぶか・いま誰か） */
  summary: ReactNode;
  /** 選択中の台帳ID（未設定は null） */
  currentId: number | null;
  /** 押した時点で呼ぶ。null は「外す」。Promise を返せば終わるまで操作を止め、失敗はダイアログの中に出す */
  onPick: (person: Operator | null) => void | Promise<void>;
  /** 「外す」ボタンの文言。選択中のときだけ出す。省略すると出さない */
  clearLabel?: string;
  /** 先頭に「自分（操作者）」と「最近選んだ人」を出し、選んだ人を最近に控える（担当者を選ぶとき） */
  quickSections?: boolean;
  /** 社員台帳に届かないときの知らせ */
  fallbackMessage: string;
  searchLabel: string;
};

/**
 * 社員台帳の在籍者から1人選ぶダイアログ（担当者・操作者の共通部分）。人数が増えても探せるように、
 * 検索欄・会社 → 部門の絞り込み（どちらも人数つきのプルダウン）と、部署ごとに数列で並べた一覧を出し、1クリックで決まる。
 *
 * <dialog> の showModal に任せる（フォーカスの閉じ込め・Escape・背景の操作不可がブラウザ標準で付く）。
 * 別のダイアログの中から開けるように body 直下へ出す。
 */
export function StaffPickerDialog({ open, onClose, title, ...body }: StaffPickerDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      el.querySelector<HTMLElement>('input[type=search]')?.focus();
    }
    if (!open && el.open) el.close();
  }, [open]);

  return createPortal(
    <dialog
      ref={ref}
      // React は close を portal ごしに親へ伝えるので、別のダイアログの中から開いたとき
      // 親まで閉じてしまう。ここで止める
      onClose={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      aria-label={title}
      className="m-auto w-[calc(100%-2rem)] max-w-2xl rounded-lg bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-900/40"
    >
      {open && <PickerBody title={title} onClose={onClose} {...body} />}
    </dialog>,
    document.body,
  );
}

function PickerBody({
  title,
  summary,
  currentId,
  onPick,
  onClose,
  clearLabel,
  quickSections = false,
  fallbackMessage,
  searchLabel,
}: Omit<StaffPickerDialogProps, 'open'>) {
  const { operators, status, selected: me } = useOperator();
  const [query, setQuery] = useState('');
  // 会社 → 部門で絞ってから氏名を選ぶ人のためのプルダウン（既定は「すべて」。打って探すのを邪魔しない）。
  // 会社を変えると部門は「すべて」へ戻す（前の会社の部門が残って0人にならないように）
  const [company, setCompany] = useState<string | null>(null);
  const [department, setDepartment] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentIds] = useState(readRecentIds);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // 絞り込みをマウスで選んだか。キーボードのときは検索欄へ移さない（閉じたプルダウンは↓1回ごとに
  // change が起きるので、移すと2つ目より先の選択肢へ進めなくなる）
  const byPointer = useRef(false);

  const people = (status === 'ok' || status === 'cached') ? operators : NO_PEOPLE;

  // 並べ方は assignee.ts の1か所（PB の選択欄も同じものを使う）。showDepartment は部署の塊以外でだけ行に部署名を出す
  const meId = me?.id ?? null;
  const companies = useMemo(() => companyOptions(people), [people]);
  const inCompany = useMemo(() => peopleInCompany(people, company), [people, company]);
  const departments = useMemo(() => departmentOptions(inCompany), [inCompany]);
  const filtered = useMemo(() => peopleInDepartmentName(inCompany, department), [inCompany, department]);
  const filtering = company !== null || department !== null;
  // 絞り込み中は「自分」「最近選んだ人」を挟まず、絞った人だけを部署ごとに出す
  const sections = useMemo(
    () =>
      buildPickerSections(filtered, {
        query,
        directoryIdOf: (p) => p.id,
        quick: quickSections && !filtering ? { meId, recentIds, meLabel: '自分（画面右上の操作者）' } : undefined,
      }),
    [filtered, query, recentIds, meId, quickSections, filtering],
  );
  const filterLabel = [company, department].filter(Boolean).join('の');
  const firstHit = sections[0]?.people[0];
  const searching = query.trim() !== '';

  // 絞り直したら一覧は先頭から見せる
  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [query, company, department]);

  const applyFilter = (nextCompany: string | null, nextDepartment: string | null) => {
    setCompany(nextCompany);
    setDepartment(nextDepartment);
    if (byPointer.current) searchRef.current?.focus();
  };
  const clearFilter = () => {
    setCompany(null);
    setDepartment(null);
    searchRef.current?.focus();
  };

  const pick = async (person: Operator | null) => {
    setBusy(true);
    setError(null);
    try {
      await onPick(person);
      if (quickSections && person?.id) rememberRecent(person.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const pickPerson = (p: Operator) => {
    if (p.id !== null) void pick(p);
  };

  // 矢印キーで一覧の中を見た目どおりに移る（検索欄から↓で先頭へ、一番上の段から↑で検索欄へ）。
  // 検索欄の←→は文字の移動なので奪わない。漢字の変換中の矢印は候補選び
  const moveFocus = (e: KeyboardEvent, from: 'search' | 'list') => {
    if (e.nativeEvent.isComposing) return;
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && (from === 'search' || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight'))) return;
    const rows = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('button[data-person]') ?? [])];
    if (rows.length === 0) return;
    e.preventDefault();
    if (from === 'search') {
      if (e.key === 'ArrowDown') rows[0]!.focus();
      return;
    }
    const next = nextInGrid(rows.map((r) => r.getBoundingClientRect()), rows.indexOf(document.activeElement as HTMLButtonElement), e.key);
    if (next < 0) searchRef.current?.focus();
    else rows[next]!.focus();
  };

  return (
    // 高さは固定。中身に合わせると、絞り込みや検索のたびに枠が伸び縮みして欄の位置が動く
    <div className="flex h-[min(85vh,44rem)] flex-col">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
        <h2 className="text-base font-semibold">{title}</h2>
        <button type="button" onClick={onClose} className="rounded px-2 py-0.5 text-lg leading-none text-slate-500 hover:bg-slate-100" aria-label="閉じる">
          ×
        </button>
      </div>

      <div className="space-y-2 border-b border-slate-200 px-5 py-3">
        {summary}
        {(status === 'ok' || status === 'cached') && (
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // 漢字の変換を確定する Enter で、先頭の人に決まってしまわないように
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter' && query.trim() !== '' && firstHit) {
                e.preventDefault();
                pickPerson(firstHit);
              } else moveFocus(e, 'search');
            }}
            placeholder="名前・よみ・部署で探す"
            aria-label={searchLabel}
            className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
          />
        )}
        {(status === 'ok' || status === 'cached') && (companies.length > 0 || departments.length > 0) && (
          <div
            className="flex flex-wrap gap-2"
            onPointerDown={() => {
              byPointer.current = true;
            }}
            onKeyDown={() => {
              byPointer.current = false;
            }}
          >
            {companies.length > 0 && (
              <FilterSelect
                label="会社"
                all={people.length}
                options={companies}
                value={company}
                onChange={(v) => applyFilter(v, null)}
              />
            )}
            {departments.length > 0 && <FilterSelect label="部門" all={inCompany.length} options={departments} value={department} onChange={(v) => applyFilter(company, v)} />}
          </div>
        )}
      </div>

      <div ref={listRef} className="min-h-24 flex-1 overflow-y-auto px-3 py-2" onKeyDown={(e) => moveFocus(e, 'list')}>
        {(status === 'ok' || status === 'cached') && !searching && filtering && filtered.length === 0 && (
          <div className="px-2 py-6 text-center text-sm text-slate-500">
            <p>{filterLabel}に在籍している人はいません。</p>
            <ClearFilterButton onClick={clearFilter} />
          </div>
        )}
        {status === 'loading' && <p className="px-2 py-6 text-center text-sm text-slate-500">社員台帳を読み込み中…</p>}
        {status === 'cached' && <p className="px-2 py-4 text-sm text-amber-800">社員台帳に接続できないため、最後に取得した名簿の控えから選べます。最新の在籍状況は台帳の復旧後に確認してください。</p>}
        {status === 'fallback' && <p className="px-2 py-4 text-sm text-amber-800">{fallbackMessage}</p>}
        {(status === 'ok' || status === 'cached') && searching && !firstHit && (
          <div className="px-2 py-6 text-center text-sm text-slate-500">
            <p>
              {filtering ? `${filterLabel}に` : ''}「{query}」に当たる人はいません。
            </p>
            {filtering ? <ClearFilterButton onClick={clearFilter} /> : <p>台帳に居ない人は、下の「社員台帳で登録」から足してください。</p>}
          </div>
        )}
        {(status === 'ok' || status === 'cached') &&
          sections.map((section) =>
            section.people.length === 0 ? null : (
              <section key={section.label} className="mb-2">
                <h3 className="sticky top-0 bg-white px-2 py-1 text-xs font-semibold text-slate-500">{section.label}</h3>
                <ul className="grid grid-cols-2 gap-x-1 sm:grid-cols-3">
                  {section.people.map((p) => {
                    const chosen = currentId === p.id;
                    // 検索欄で Enter を押すと決まる人
                    const enterTarget = searching && p === firstHit;
                    const mark = retirementMark(p.retiredOn);
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          data-person
                          disabled={busy}
                          aria-pressed={chosen}
                          onClick={() => pickPerson(p)}
                          title={[p.fullName, p.departmentName].filter(Boolean).join(' / ')}
                          className={`flex min-h-9 w-full flex-col justify-center rounded px-2 py-1 text-left text-sm hover:bg-slate-100 focus:bg-blue-50 focus:outline-none disabled:opacity-50 ${chosen ? 'bg-blue-50 font-semibold text-blue-900 ring-1 ring-blue-300 ring-inset' : enterTarget ? 'bg-slate-100 ring-1 ring-slate-300 ring-inset' : ''}`}
                        >
                          <span className="flex flex-wrap items-center gap-x-1.5">
                            {p.fullName}
                            {chosen && <span className="text-xs font-normal text-blue-700">選択中</span>}
                            {enterTarget && <span className="text-xs font-normal text-slate-500">Enter で決定</span>}
                            {mark && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-normal text-amber-900">{mark}</span>}
                          </span>
                          {section.showDepartment && p.departmentName && (
                            <span className="truncate text-xs font-normal text-slate-500">{p.departmentName}</span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ),
          )}
      </div>

      {error && <p className="border-t border-slate-200 px-5 py-2 text-sm text-red-700">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3">
        <a
          href={STAFF_DIRECTORY_PAGE}
          target="_blank"
          rel="noopener"
          className="text-sm text-blue-700 hover:underline"
          title="名簿は社員台帳1か所で管理しています。足した人は、この画面へ戻ると一覧に出ます"
        >
          一覧に居ない人は社員台帳で登録 ↗
        </a>
        <div className="flex gap-2">
          {clearLabel && currentId !== null && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void pick(null)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {clearLabel}
            </button>
          )}
          <button type="button" onClick={onClose} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

function ClearFilterButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mt-2 rounded-md border border-slate-300 px-3 py-1.5 text-sm text-blue-700 hover:bg-slate-50">
      絞り込みを外して全員から探す
    </button>
  );
}

/** 会社・部門の絞り込みの1段（「すべて」＋選択肢。人数つき・1クリックで決まる） */
function FilterSelect({
  label,
  all,
  options,
  value,
  onChange,
}: {
  label: string;
  all: number;
  options: FilterOption[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <label className="flex min-w-0 flex-1 basis-48 items-center gap-2 text-xs font-semibold text-slate-500">
      <span className="shrink-0">{label}</span>
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
        aria-label={`${label}で絞り込み`}
        className={`min-w-0 flex-1 rounded-md border px-2 py-1.5 text-sm font-normal focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none ${value === null ? 'border-slate-300 text-slate-700' : 'border-blue-300 bg-blue-50 text-blue-900'}`}
      >
        <option value="">すべて（{all}人）</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.value}（{o.count}人）
          </option>
        ))}
      </select>
    </label>
  );
}
