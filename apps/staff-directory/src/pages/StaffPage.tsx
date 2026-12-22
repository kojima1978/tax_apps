import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useLoad } from '../hooks/useLoad';
import { LinkTroubleNote } from '../components/LinkTroubleNote';
import { normalizeQuery } from '../lib';
import { ErrorBanner, PageHeader, btn, controlClass } from '../components/ui';
import StaffDialog from '../components/StaffDialog';
import { formatSort, parseSort, sortStaff, toggleSort, DEFAULT_SORT, type SortKey } from '../staffSort';
import {
  MISSING_KEYS,
  MISSING_LABEL,
  NO_DEPARTMENT,
  countByDepartment,
  countMissing,
  filledColumns,
  groupByDepartment,
  isMissing,
  matchesAffiliation,
  nextStaffId,
  pageNumbers,
  paginate,
  parseMissing,
  parsePage,
  type OptionalColumn,
  type StaffGroup,
} from '../staffList';
import type { Affiliation, Staff, StaffStatus } from '../types';
import { fetchWorkloads, indexWorkloads, primaryActive, retiredWithWorkload, withWorkload, workloadLines, workloadTitle } from '../workload';
import { formatRetireDate, jstToday, retireCountdown, retirementState, scheduledRetirees, type RetirementState } from '../retirement';

const STATUS_TABS: { value: StaffStatus; label: string }[] = [
  { value: 'active', label: '在籍' },
  { value: 'retired', label: '退職' },
  { value: 'all', label: 'すべて' },
];

// 表はヘッダーと同じ幅のカードに収める。中身の長さが決まっている列は幅を固定し、
// 残りは所属（兼務で長くなる）に回す ── 均等に割ると短い列の間ばかり空いて行を追いにくい
// 見出しを押すと並び替える列は sortKey を持つ（氏名は漢字の文字コード順にしかならないので持たせない）
// 担当は各アプリの担当件数（進行中）の合計。押すと多い順から
// optional の列は、全員が空なら出さない（staffList の filledColumns）。
// under の列は、狭い画面では列にせず、その名前の列の2行目に出す（横にずらさずに見られるように）
const COLUMNS: { label: string; width?: string; sortKey?: SortKey; right?: boolean; optional?: OptionalColumn; under?: string }[] = [
  { label: '社員番号', width: 'w-28', sortKey: 'employeeNo', optional: 'employeeNo', under: '氏名' },
  { label: '氏名', width: 'w-[38%] lg:w-40' },
  { label: 'フリガナ', width: 'w-48', sortKey: 'kana', optional: 'kana', under: '氏名' },
  { label: '所属', sortKey: 'affiliation' },
  { label: '担当', width: 'w-[4.75rem] lg:w-24', sortKey: 'workload', right: true },
  { label: '携帯電話', width: 'w-36', optional: 'mobile', under: '所属' },
];

const pagerClass = (current: boolean) =>
  `min-w-9 rounded-md px-2.5 py-1.5 tabular-nums ${
    current ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100 disabled:cursor-default disabled:text-slate-300 disabled:hover:bg-transparent'
  }`;

const isStatus = (v: string | null): v is StaffStatus => STATUS_TABS.some((t) => t.value === v);

// 絞り込み・検索語・並びは URL に持つ（再読み込みや「戻る」で消さない。部署・会社の在籍数からもここへ飛ぶ）。
// 既定の値は URL に書かない
export default function StaffPage() {
  const [params, setParams] = useSearchParams();
  const statusParam = params.get('status');
  const status: StaffStatus = isStatus(statusParam) ? statusParam : 'active';
  const company = params.get('company') ?? '';
  const department = params.get('department') ?? '';
  // 検索欄は手元の state を正にして URL へ写す。URL の更新は遷移として遅れて届くことがあり、
  // それを入力欄の値にすると日本語入力の変換中に文字が巻き戻る
  const [query, setQueryState] = useState(() => params.get('q') ?? '');
  const sort = parseSort(params.get('sort'));
  // 未入力の人だけに絞る（?missing=kana など。押すたびに切り替え）
  const missing = parseMissing(params.get('missing'));
  // 担当（進行中）の残っている人だけに絞る（?assigned=1。「退職者の担当あり」のチップから）
  const assignedOnly = params.get('assigned') === '1';
  // 退職予定（退職日が今日以降でまだ在籍）の人だけに絞る（?retiring=1）
  const retiringOnly = params.get('retiring') === '1';
  const pageParam = parsePage(params.get('page'));
  // 1文字打つたびに履歴が積まれないよう、置き換えで書く。
  // 絞り込み・並びを変えたら1ページ目へ戻す（ページだけ変えるときは page を渡す）
  const setParam = (patch: Record<string, string>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (!('page' in patch)) next.delete('page');
        for (const [k, v] of Object.entries(patch)) {
          if (v === '') next.delete(k);
          else next.set(k, v);
        }
        return next;
      },
      { replace: true },
    );
  // 「退職者の担当あり」は退職の一覧、「退職予定」は在籍の一覧のための絞り込みなので、切り替えたら外す
  const setStatus = (v: StaffStatus) => setParam({ status: v === 'active' ? '' : v, assigned: '', retiring: '' });
  const setQuery = (v: string) => {
    setQueryState(v);
    setParam({ q: v.trim() === '' ? '' : v });
  };
  // undefined = 閉じている、null = 新規、Staff = 編集
  const [editing, setEditing] = useState<Staff | null | undefined>(undefined);

  const loadStaff = useCallback(() => api.listStaff(status), [status]);
  const staff = useLoad(loadStaff);
  const departments = useLoad(api.listDepartments);
  const companies = useLoad(api.listCompanies);
  // 担当件数は各アプリから（読めないアプリは「—」。一覧の表示は待たない）
  const workloads = useLoad(fetchWorkloads);
  const workloadIndex = useMemo(() => indexWorkloads(workloads.data ?? []), [workloads.data]);
  // 「退職者の担当あり」はどのタブでも数えて出す（在籍の一覧を見ているときにも気づけるように）
  const loadRetired = useCallback(() => api.listStaff('retired'), []);
  const retired = useLoad(loadRetired);
  const retiredAssigned = useMemo(() => retiredWithWorkload(retired.data ?? [], workloadIndex), [retired.data, workloadIndex]);

  // 会社が1つだけなら会社名は出さない（全員同じで情報にならない）
  const multiCompany = (companies.data?.length ?? 0) > 1;
  // 一覧の所属は略式名称（正式名称だと所属の欄で折り返し、行が2段になって縦に長くなる）。正式名称は見出しと title に出す
  const companyShort = useMemo(() => new Map((companies.data ?? []).map((c) => [c.id, c.displayShortName])), [companies.data]);

  // 絞り込みの帯は広い画面で上端に残す。表の見出しはその下に止める（帯は折り返すと高さが変わるので測って渡す）
  const filterBarRef = useRef<HTMLDivElement>(null);
  const [filterBarHeight, setFilterBarHeight] = useState(0);
  useEffect(() => {
    const el = filterBarRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setFilterBarHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const departmentOptions = useMemo(
    () => (departments.data ?? []).filter((d) => company === '' || String(d.companyId) === company),
    [departments.data, company],
  );

  const sortOrder = useMemo(
    () => ({
      company: new Map((companies.data ?? []).map((c) => [c.id, c.sortOrder])),
      department: new Map((departments.data ?? []).map((d) => [d.id, d.sortOrder])),
      workload: (id: number) => primaryActive(workloadIndex, id),
    }),
    [companies.data, departments.data, workloadIndex],
  );

  // 会社・検索語で絞った人。部署の選択肢の人数はここから数える（部署で絞る前。選んだら何人出るかを先に見せる）
  const beforeDepartment = useMemo(() => {
    const q = normalizeQuery(query);
    return (staff.data ?? []).filter((s) => {
      if (!matchesAffiliation(s, company, '')) return false;
      if (!q) return true;
      return [s.fullName, s.shortName, s.nameKana, s.mobilePhone, ...s.affiliations.map((a) => a.employeeNo ?? '')].some((v) =>
        normalizeQuery(v).includes(q),
      );
    });
  }, [staff.data, company, query]);
  const departmentCounts = useMemo(() => countByDepartment(beforeDepartment, company), [beforeDepartment, company]);
  // 部署の選択肢。人数は選ぶ前に見えるように添える。0人の部署は出さない（選んでも空になるだけ）。
  // ただし選んでいる部署は、検索などで0人になっても選んだままの表示が崩れないよう残す
  const departmentChoices = useMemo(
    () => [
      ...departmentOptions.map((d) => ({
        value: String(d.id),
        label: `${multiCompany && company === '' ? `${d.companyName} ` : ''}${d.name}${d.active ? '' : '（使用停止）'}`,
      })),
      { value: NO_DEPARTMENT, label: '未所属' },
    ].filter((c) => (departmentCounts.get(c.value) ?? 0) > 0 || c.value === department),
    [departmentOptions, departmentCounts, department, multiCompany, company],
  );

  // さらに部署で絞った人。未入力の数はここから数える（未入力の絞り込みを掛ける前）
  const matched = useMemo(
    () => (department === '' ? beforeDepartment : beforeDepartment.filter((s) => matchesAffiliation(s, company, department))),
    [beforeDepartment, company, department],
  );

  const missingCounts = useMemo(() => countMissing(matched), [matched]);
  // 日付が変わったら判定も変わるので、描画のたびに日本時間の今日を取る
  const today = jstToday();
  const retiring = useMemo(() => scheduledRetirees(matched, today), [matched, today]);
  const retiringAssigned = useMemo(() => withWorkload(retiring, workloadIndex), [retiring, workloadIndex]);

  const rows = useMemo(
    () =>
      sortStaff(
        matched.filter(
          (s) =>
            (!missing || isMissing(s, missing)) &&
            (!assignedOnly || (primaryActive(workloadIndex, s.id) ?? 0) > 0) &&
            (!retiringOnly || retirementState(s.retiredOn, today) === 'scheduled'),
        ),
        sort,
        sortOrder,
      ),
    [matched, missing, assignedOnly, retiringOnly, today, workloadIndex, sort.key, sort.desc, sortOrder],
  );

  // 人数が増えても1画面が長くならないよう、50人ずつのページに分ける（「保存して次の人へ」はページをまたいで全体から選ぶ）
  const paged = useMemo(() => paginate(rows, pageParam), [rows, pageParam]);
  const tableTopRef = useRef<HTMLDivElement>(null);
  const goToPage = (p: number) => {
    setParam({ page: p === 1 ? '' : String(p) });
    tableTopRef.current?.scrollIntoView({ block: 'start' });
  };

  // 所属で並べているときだけ、部署が変わる行に小見出しを入れる（ほかの並びでは部署が飛び飛びになり、見出しだらけになる）
  const groups = useMemo(
    (): (StaffGroup | { key: ''; staff: Staff[] })[] =>
      sort.key === 'affiliation' ? groupByDepartment(paged.items) : [{ key: '', staff: paged.items }],
    [paged.items, sort.key],
  );

  const filled = useMemo(() => filledColumns(staff.data ?? []), [staff.data]);
  const columns = COLUMNS.filter((c) => !c.optional || filled.has(c.optional));

  const sortButton = (label: string, key: SortKey) => {
    const active = sort.key === key;
    return (
      <button
        type="button"
        className={`inline-flex items-center gap-1 hover:text-slate-800 ${active ? 'text-teal-700' : ''}`}
        title="押すと並び替え（もう一度押すと逆順）"
        onClick={() => {
          const next = toggleSort(sort, key);
          const isDefault = next.key === DEFAULT_SORT.key && next.desc === DEFAULT_SORT.desc;
          setParam({ sort: isDefault ? '' : formatSort(next) });
        }}
      >
        {label}
        <span aria-hidden className={active ? '' : 'text-slate-300'}>
          {active && sort.desc ? '▼' : '▲'}
        </span>
      </button>
    );
  };

  const total = staff.data?.length ?? 0;
  const filtered = company !== '' || department !== '' || query.trim() !== '' || missing !== null || assignedOnly || retiringOnly;
  // 在籍状況と並びは残し、絞り込みだけ外す
  const clearFilters = () => {
    setQueryState('');
    setParam({ company: '', department: '', q: '', missing: '', assigned: '', retiring: '' });
  };
  const retiredChipActive = status === 'retired' && assignedOnly;
  const statusLabel = STATUS_TABS.find((t) => t.value === status)!.label;

  // 「保存して次の人へ」: 保存する前の一覧（絞り込み・並び）で次の人を決め、読み直した値で開く ──
  // 未入力で絞っていると、直した人は読み直した一覧から消えるため
  async function handleSaved(next: boolean) {
    const nextId = next && editing ? nextStaffId(rows, editing.id) : null;
    const [fresh] = await Promise.all([staff.reload(), departments.reload(), companies.reload(), retired.reload()]);
    setEditing(nextId === null ? undefined : (fresh?.find((s) => s.id === nextId) ?? undefined));
  }
  const editingIndex = editing ? rows.findIndex((s) => s.id === editing.id) : -1;

  const affiliationText = (a: Affiliation, short = false) =>
    [multiCompany ? (short ? (companyShort.get(a.companyId) ?? a.companyName) : a.companyName) : '', a.departmentName ?? '']
      .filter(Boolean)
      .join(' ');

  // 部署の小見出し（主所属）。会社が1つなら部署名だけ
  const groupLabel = (g: StaffGroup) =>
    g.companyName === null ? '所属なし' : [multiCompany ? g.companyName : '', g.departmentName ?? '未所属'].filter(Boolean).join(' ');

  return (
    <div className="space-y-6">
      <PageHeader
        title="社員"
        description="行を押すと編集します。"
        actions={
          <button type="button" className={btn.primary} onClick={() => setEditing(null)}>
            ＋ 社員を追加
          </button>
        }
      />
      <ErrorBanner message={staff.error ?? departments.error ?? companies.error ?? retired.error} />

      <div
        ref={tableTopRef}
        className="scroll-mt-4 rounded-lg border border-slate-200 bg-white shadow-sm"
        style={{ '--filter-bar-h': `${filterBarHeight}px` } as CSSProperties}
      >
        {/* 広い画面では下へスクロールしても絞り込み・検索を上端に残す（上まで戻らずに絞り直せるように） */}
        <div ref={filterBarRef} className="rounded-t-lg bg-white lg:sticky lg:top-0 lg:z-20">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex rounded-md border border-slate-300 bg-white p-0.5" role="group" aria-label="在籍状況">
            {STATUS_TABS.map((t) => (
              <button
                key={t.value}
                type="button"
                aria-pressed={status === t.value}
                onClick={() => setStatus(t.value)}
                className={`rounded px-3 py-1.5 text-sm ${
                  status === t.value ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {multiCompany && (
            <select
              value={company}
              onChange={(e) => setParam({ company: e.target.value, department: '' })}
              className={`${controlClass} w-[calc(50%-0.375rem)] sm:w-44`}
              aria-label="会社で絞り込み"
            >
              <option value="">すべての会社</option>
              {companies.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <select
            value={department}
            onChange={(e) => setParam({ department: e.target.value })}
            className={`${controlClass} ${multiCompany ? 'w-[calc(50%-0.375rem)]' : 'w-full'} sm:w-56`}
            aria-label="部署で絞り込み"
          >
            <option value="">すべての部署（{beforeDepartment.length}名）</option>
            {departmentChoices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}（{departmentCounts.get(c.value) ?? 0}名）
              </option>
            ))}
          </select>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && query !== '' && setQuery('')}
            placeholder="氏名・番号・電話で検索"
            title="氏名・略称・フリガナ・社員番号・電話で検索（Esc で消す）"
            aria-label="社員を検索"
            className={`${controlClass} min-w-56 flex-1`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-slate-200 px-4 py-2 text-sm">
          <span className="font-medium tabular-nums text-slate-700" aria-live="polite">
            {statusLabel} {total}名{filtered && `中 ${rows.length}名`}
            {paged.pageCount > 1 && (
              <span className="ml-1 font-normal text-slate-500">
                （{paged.start + 1}〜{paged.start + paged.items.length}名目）
              </span>
            )}
          </span>
          {MISSING_KEYS.map((k) => {
            const active = missing === k;
            // 0人なら出さない。ただし絞り込み中のものは、全員埋め終わっても解除できるように残す
            if (missingCounts[k] === 0 && !active) return null;
            return (
              <button
                key={k}
                type="button"
                aria-pressed={active}
                onClick={() => setParam({ missing: active ? '' : k })}
                title={active ? '押すと絞り込みを解除' : 'この人だけに絞り込む'}
                className={`rounded-full px-2.5 py-0.5 text-xs ring-1 ${
                  active ? 'bg-amber-600 text-white ring-amber-600' : 'bg-amber-50 text-amber-800 ring-amber-200 hover:bg-amber-100'
                }`}
              >
                {MISSING_LABEL[k]} {missingCounts[k]}名{active && ' ✕'}
              </button>
            );
          })}
          {(retiring.length > 0 || retiringOnly) && (
            <button
              type="button"
              aria-pressed={retiringOnly}
              onClick={() => setParam({ retiring: retiringOnly ? '' : '1' })}
              title={
                retiringOnly
                  ? '押すと絞り込みを解除'
                  : '退職日が決まっていて、まだ在籍している人だけを出します（退職日の翌日から退職の一覧へ移ります）'
              }
              className={`rounded-full px-2.5 py-0.5 text-xs ring-1 ${
                retiringOnly ? 'bg-orange-600 text-white ring-orange-600' : 'bg-orange-50 text-orange-800 ring-orange-200 hover:bg-orange-100'
              } ${retiringAssigned.length > 0 ? 'font-medium' : ''}`}
            >
              退職予定 {retiring.length}名{retiringAssigned.length > 0 && `（担当あり ${retiringAssigned.length}名）`}
              {retiringOnly && ' ✕'}
            </button>
          )}
          {(retiredAssigned.length > 0 || retiredChipActive) && (
            <button
              type="button"
              aria-pressed={retiredChipActive}
              onClick={() => setParam(retiredChipActive ? { assigned: '' } : { status: 'retired', assigned: '1' })}
              title={
                retiredChipActive
                  ? '押すと絞り込みを解除'
                  : '退職した人のうち、まだ担当の案件（進行中）が残っている人だけを出します。引き継ぎ先は各アプリで決めてください'
              }
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${
                retiredChipActive ? 'bg-rose-600 text-white ring-rose-600' : 'bg-rose-50 text-rose-800 ring-rose-300 hover:bg-rose-100'
              }`}
            >
              退職者の担当あり {retiredAssigned.length}名{retiredChipActive && ' ✕'}
            </button>
          )}
          {/* 人数の行の右端に置く（操作の行に足すと、狭い画面でこれだけ次の行へ落ちる） */}
          {filtered && (
            <button
              type="button"
              className="ml-auto rounded px-2 py-0.5 text-sm text-teal-700 hover:bg-teal-50 hover:underline"
              onClick={clearFilters}
              title="在籍状況と並びはそのまま、絞り込みだけ外します"
            >
              ✕ 条件をクリア
            </button>
          )}
        </div>
        </div>
        <LinkTroubleNote
          className="mx-4 my-2"
          unreachable={workloadIndex.unreachable}
          consequence={
            workloadIndex.unreachable.length === workloadIndex.apps.length
              ? '担当は「—」にしています。'
              : '担当の数は読めたアプリの分だけ出しています（このアプリの分は入っていません）。'
          }
        />

        {/* 幅のある画面は見出しをページの上端に残す。狭い画面は氏名・所属・担当の3列に畳み、横にはずらさない */}
        <div>
          <table className="w-full table-fixed text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                {columns.map((c) => {
                  // 狭い画面で畳んだ列の並び替えは、畳んだ先の見出しの下に置く
                  const folded = columns.filter((x) => x.under === c.label && x.sortKey);
                  const active = [c, ...folded].some((x) => x.sortKey === sort.key);
                  return (
                    <th
                      key={c.label}
                      className={`${c.width ?? ''} ${c.right ? 'text-right' : ''} ${c.under ? 'max-lg:hidden' : ''} z-10 whitespace-nowrap bg-slate-50 ${c.label === '氏名' ? 'pr-2 pl-4' : c.right ? 'pr-4 pl-2' : 'px-2'} py-2 align-top lg:sticky lg:top-(--filter-bar-h) lg:px-4 font-medium shadow-[inset_0_-1px_0_var(--color-slate-200)]`}
                      aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : undefined}
                    >
                      {c.sortKey ? (
                        sortButton(c.label, c.sortKey)
                      ) : (
                        c.label
                      )}
                      {folded.map((x) => (
                        <span key={x.label} className="mt-1 block lg:hidden">
                          {sortButton(x.label, x.sortKey!)}
                        </span>
                      ))}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {groups.map((g) => [
                'companyName' in g && (
                  <tr key={`group-${g.key}`} className="bg-slate-100/70">
                    <th colSpan={columns.length} scope="colgroup" className="px-4 py-1.5 text-left text-xs font-semibold text-slate-600">
                      {groupLabel(g)}
                      <span className="ml-2 font-normal text-slate-500">{g.staff.length}名</span>
                    </th>
                  </tr>
                ),
                ...g.staff.map((s) => {
                const [primary, ...others] = s.affiliations;
                const state = retirementState(s.retiredOn, today);
                return (
                  <tr
                    key={s.id}
                    onClick={() => setEditing(s)}
                    className={`cursor-pointer hover:bg-teal-50/50 ${state === 'retired' ? 'text-slate-400' : ''}`}
                  >
                    {filled.has('employeeNo') && <td className="px-4 py-2.5 tabular-nums max-lg:hidden">{s.employeeNo ?? ''}</td>}
                    <td className="py-2.5 pr-2 pl-4 align-top font-medium break-words lg:truncate lg:px-4" title={s.fullName}>
                      <button type="button" className="text-left hover:underline" onClick={() => setEditing(s)}>
                        {s.fullName}
                      </button>
                      {(s.nameKana || s.employeeNo) && (
                        <span className="block text-xs font-normal text-slate-500 lg:hidden">
                          {[s.nameKana, s.employeeNo].filter(Boolean).join('・')}
                        </span>
                      )}
                    </td>
                    {filled.has('kana') && (
                      <td className="truncate px-4 py-2.5 max-lg:hidden" title={s.nameKana}>
                        {s.nameKana}
                      </td>
                    )}
                    <td className="px-2 py-2.5 align-top lg:px-4">
                      {/* 広い画面は1行に収める（はみ出す分は … にして、全部は title で）。狭い画面は折り返して全部出す */}
                      <div className="flex min-w-0 items-center gap-x-2 gap-y-1 max-lg:flex-wrap">
                      <span className="lg:truncate" title={s.affiliations.map((a) => affiliationText(a)).join('\n')}>
                        {primary && affiliationText(primary, true)}
                      </span>
                      {others.length > 0 && (
                        <span
                          className="shrink-0 whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600"
                          title={others.map((a) => affiliationText(a)).join('\n')}
                        >
                          ほか{others.length}社
                        </span>
                      )}
                      {state === 'scheduled' && s.retiredOn && (
                        <span
                          className="shrink-0 whitespace-nowrap rounded bg-orange-50 px-1.5 py-0.5 text-xs text-orange-800 ring-1 ring-orange-200"
                          title={`退職日 ${s.retiredOn}（${retireCountdown(s.retiredOn, today)}）。その日までは在籍です`}
                        >
                          {formatRetireDate(s.retiredOn, today)} 退職予定
                        </span>
                      )}
                      </div>
                      {s.mobilePhone && <span className="block text-xs tabular-nums text-slate-500 lg:hidden">{s.mobilePhone}</span>}
                    </td>
                    <WorkloadCell n={workloads.data ? primaryActive(workloadIndex, s.id) : undefined} state={state} title={workloads.data ? workloadTitle(workloadLines(workloadIndex, s.id)) : '担当件数を読んでいます'} />
                    {filled.has('mobile') && <td className="px-4 py-2.5 tabular-nums max-lg:hidden">{s.mobilePhone}</td>}
                  </tr>
                );
                }),
              ])}
              {staff.data && rows.length === 0 && (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-8 text-center text-slate-500">
                    該当する社員がいません
                    {filtered && (
                      <button type="button" className="ml-3 text-teal-700 underline hover:text-teal-800" onClick={clearFilters}>
                        条件をクリア
                      </button>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {paged.pageCount > 1 && (
          <nav className="flex items-center justify-center gap-1 border-t border-slate-200 px-4 py-3 text-sm" aria-label="ページ送り">
            <button type="button" className={pagerClass(false)} disabled={paged.page === 1} onClick={() => goToPage(paged.page - 1)}>
              ‹ 前へ
            </button>
            {pageNumbers(paged.page, paged.pageCount).map((p, i) =>
              p === '…' ? (
                <span key={`gap-${i}`} className="px-1 text-slate-400">
                  …
                </span>
              ) : (
                <button
                  key={p}
                  type="button"
                  aria-current={p === paged.page ? 'page' : undefined}
                  className={pagerClass(p === paged.page)}
                  onClick={() => goToPage(p)}
                >
                  {p}
                </button>
              ),
            )}
            <button
              type="button"
              className={pagerClass(false)}
              disabled={paged.page === paged.pageCount}
              onClick={() => goToPage(paged.page + 1)}
            >
              次へ ›
            </button>
          </nav>
        )}
      </div>

      {editing !== undefined && companies.data && (
        <StaffDialog
          // 次の人へ移るときは作り直す（入力欄・変更の有無を前の人から持ち越さない）
          key={editing?.id ?? 'new'}
          staff={editing}
          companies={companies.data}
          departments={departments.data ?? []}
          onClose={() => setEditing(undefined)}
          onSaved={(next) => void handleSaved(next)}
          hasNext={editing !== null && nextStaffId(rows, editing.id) !== null}
          workload={editing && workloads.data ? workloadLines(workloadIndex, editing.id) : undefined}
          position={editingIndex >= 0 ? `${rows.length}名中 ${editingIndex + 1}人目` : undefined}
        />
      )}
    </div>
  );
}

// 担当の件数。undefined = 読んでいる途中、null = どのアプリも読めない（「—」）。
// 退職した人に残っている担当は赤（引き継ぎ漏れ）、退職予定の人に残っている担当は橙（引き継ぎの準備）で出す
function WorkloadCell({ n, state, title }: { n: number | null | undefined; state: RetirementState; title: string }) {
  const left = (n ?? 0) > 0;
  const tone =
    left && state === 'retired' ? 'font-semibold text-rose-700' : left && state === 'scheduled' ? 'font-semibold text-orange-700' : n === 0 ? 'text-slate-400' : '';
  return (
    <td className={`py-2.5 pr-4 pl-2 text-right align-top tabular-nums lg:px-4 ${tone}`} title={title}>
      {n === undefined ? '' : n === null ? '—' : `${n}件`}
    </td>
  );
}
