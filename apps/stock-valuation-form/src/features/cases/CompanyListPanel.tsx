// トップの会社一覧。1社1行で、選ぶとその会社の年分（年度一覧）へ入る。
//
// 年分をここに全部並べていた頃は、翌年度更新を重ねた会社があるだけで画面が縦に伸びて、
// 目当ての会社を探すのに巻き取る必要があった。1行にまとめると、縦の長さは会社の数で決まる。
//
// まとめ方（同じ会社かどうかの判定）は caseGroups が決める。ここは並べるだけ。

import { useState } from 'react';
import { useOperator, type Operator } from '@/shared/staff-directory/operator';
import { ArchivedToggle } from './ArchivedToggle';
import { CaseDeleteDialog } from './CaseDeleteDialog';
import { TrashCaseList } from './TrashCaseList';
import { casesInView } from './caseTrash';
import type { CaseSummary } from './api';
import { type AssigneeFilter, assigneeFilterPeople, parseAssigneeFilter, staffFilter } from '@/shared/staff-directory/assignee';
import { assigneeLabel, filterGroupsByAssignee } from './caseAssignee';
import { filterCasesByCompany } from './caseFilter';
import { groupCasesByCompany, type CaseGroup } from './caseGroups';
import { caseDisplayName, formatSavedAt } from './caseLabels';
import { useOpenCase } from './useOpenCase';
import type { CaseStore } from './useCases';

/** 絞り込み欄を出す会社数。数社のうちは探すより目で追うほうが早い。 */
const FILTER_MIN_COMPANIES = 5;

/** 担当者の絞り込みの控え。一覧に戻るたびに「すべて」へ戻ると、毎回選び直すことになる。 */
const ASSIGNEE_FILTER_KEY = 'stock-valuation-form:case-assignee-filter';

// 社員台帳の「担当件数」から ?assignee=staff:<台帳ID> で開かれたときは、控えより URL を優先する
const ASSIGNEE_PARAM = 'assignee';

function readAssigneeFilter(): AssigneeFilter {
  const fromUrl = new URLSearchParams(window.location.search).get(ASSIGNEE_PARAM);
  if (fromUrl !== null) return parseAssigneeFilter(fromUrl);
  try {
    return parseAssigneeFilter(localStorage.getItem(ASSIGNEE_FILTER_KEY));
  } catch {
    return 'all';
  }
}

interface CompanyListPanelProps {
  store: CaseStore;
  /** その会社の年度一覧へ移る。 */
  onOpenCompany: (groupKey: string) => void;
  /** 年分が1つだけの会社は、一覧から直接その帳票へ入れる。 */
  onEnterForm: () => void;
}

/**
 * 行の2段目。どの会社かを見分ける手がかり（一番新しい年分の課税時期と更新日時、その年分の担当）を出す。
 */
function companyMeta(group: CaseGroup<CaseSummary>, people: readonly Operator[]): string {
  const latest = group.items[0]!;
  const archived = group.items.filter((item) => item.archivedAt !== null).length;
  const assignee = assigneeLabel(latest.assignee, people);
  return [
    `課税時期 ${latest.taxPeriod === '' ? '未入力' : latest.taxPeriod}`,
    `更新 ${formatSavedAt(latest.updatedAt)}`,
    assignee === null ? '' : `担当 ${assignee}`,
    archived === 0 ? '' : `ゴミ箱 ${archived}件`,
  ].filter((part) => part !== '').join(' ／ ');
}

export function CompanyListPanel({ store, onOpenCompany, onEnterForm }: CompanyListPanelProps) {
  const [query, setQuery] = useState('');
  const { busy, act, open } = useOpenCase(store, onEnterForm);
  const [deleting, setDeleting] = useState<CaseGroup<CaseSummary> | null>(null);
  const [notice, setNotice] = useState('');
  const { selected: me, operators, status: directory } = useOperator();
  const [assigneeFilter, setAssigneeFilterState] = useState<AssigneeFilter>(readAssigneeFilter);
  const setAssigneeFilter = (next: AssigneeFilter) => {
    setAssigneeFilterState(next);
    try { localStorage.setItem(ASSIGNEE_FILTER_KEY, next); } catch { /* 控えられなくても絞り込みは効く */ }
    // 選び直したら URL の指定は外す（残すと再読み込みで台帳から来たときの人に戻る）
    const url = new URL(window.location.href);
    if (url.searchParams.has(ASSIGNEE_PARAM)) {
      url.searchParams.delete(ASSIGNEE_PARAM);
      window.history.replaceState(window.history.state, '', url);
    }
  };
  // 「担当者別」に出すのは実際にどこかの年分の担当になっている人だけ（選んで0件になる人を並べない）
  const filterPeople = assigneeFilterPeople(store.allCases.map((c) => c.assignee), operators);
  // 台帳が引けない間は絞らない。「自分の担当」が誰か決まらず、黙って0件に見えてしまう。
  // 担当の年分が無くなった人を選んだままのときも「すべて」へ戻す
  const staleStaff = assigneeFilter.startsWith('staff:') && !filterPeople.some((p) => staffFilter(p.staffId) === assigneeFilter);
  const activeFilter: AssigneeFilter = directory === 'ok' && !staleStaff ? assigneeFilter : 'all';

  const viewCases = casesInView(store.allCases, store.includeArchived);
  const visible = filterCasesByCompany(viewCases, query);
  // 担当者は会社の塊に対して絞る（年分を先に落とすと、残った年分だけで塊が組まれて
  // 「N年分」や一番新しい課税時期が実際と食い違う）。
  // 通常一覧の会社キーのまとめ方はゴミ箱の切替で変えない。
  const allGroups = groupCasesByCompany(store.allCases);
  const selectedIds = new Set(visible.map(item => item.id));
  const groups = filterGroupsByAssignee(allGroups.map(group => ({ ...group, items: group.items.filter(item => selectedIds.has(item.id)) })).filter(group => group.items.length > 0), activeFilter, me?.id ?? null);

  const renderGroup = (group: CaseGroup<CaseSummary>) => {
    const items = group.items;
    // 年分が1つだけで、それがゴミ箱に入っていないときだけ帳票への近道を出す
    // （ゴミ箱の案件を開く口はここには作らない。復元してから開く）。
    const shortcut = items.length === 1 && items[0]!.archivedAt === null ? items[0]! : null;
    const editing = items.some((item) => item.id === store.currentId);

    return (
      <li
        key={group.key}
        className={`case-row${editing ? ' is-current' : ''}`}
      >
        <button
          type="button"
          className="case-row-main case-row-open"
          disabled={busy}
          onClick={() => onOpenCompany(group.key)}
          title="この会社の年分（課税時期ごとの案件）を一覧します"
        >
          <span className="case-row-name">
            {group.companyName.trim() === '' ? caseDisplayName(items[0]!) : group.companyName}
          </span>
          <span className="case-row-updated">{companyMeta(group, operators)}</span>
          {editing && <span className="case-row-period">編集中</span>}
        </button>
        <div className="case-row-actions">
          {shortcut !== null ? (
            <button
              type="button"
              className="app-tool-btn"
              disabled={busy}
              title="この会社の帳票を開きます"
              onClick={() => open(shortcut.id)}
            >
              {shortcut.id === store.currentId ? '続きを開く' : '開く'}
            </button>
          ) : (
            <span className="case-group-count">{items.length}年分</span>
          )}
          <button type="button" className="case-row-quiet is-danger case-company-delete" disabled={busy}
            aria-label={`${group.companyName || '会社名未入力'}の案件を削除`}
            onClick={() => {setNotice('');setDeleting(group);}}>削除</button>
        </div>
      </li>
    );
  };

  return (
    <section className="cases-panel">
      <ArchivedToggle store={store} disabled={busy} />
      <div className="case-actions">
        <h2 className="check-title">{store.includeArchived ? 'ゴミ箱' : '会社の一覧'}</h2>
        {(store.allCases.length >= FILTER_MIN_COMPANIES || store.includeArchived) && (
          <label className="cases-filter">
            会社名で絞り込み
            <input
              id="case-filter-company"
              name="case.filterCompany"
              type="search"
              value={query}
              placeholder="会社名の一部"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        )}
        {directory === 'ok' && (
          <label className="cases-filter">
            担当
            <select
              id="case-filter-assignee"
              name="case.filterAssignee"
              value={activeFilter}
              onChange={(e) => setAssigneeFilter(parseAssigneeFilter(e.target.value))}
            >
              <option value="all">すべて</option>
              <option value="mine">自分の担当{me ? `（${me.fullName}）` : ''}</option>
              <option value="none">担当者なし</option>
              {filterPeople.length > 0 && (
                <optgroup label="担当者別">
                  {filterPeople.map((p) => (
                    <option key={p.staffId} value={staffFilter(p.staffId)}>{p.name}</option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
        )}
      </div>

      {notice && <div className="case-action-notice" role="status">{notice}{!store.includeArchived && <button type="button" className="case-row-quiet" onClick={() => store.setIncludeArchived(true)}>ゴミ箱を見る</button>}</div>}

      {activeFilter === 'mine' && me === null && (
        <p className="case-filter-hint">
          「自分の担当」で絞るには、画面右上の「操作者」で自分を選んでください。
        </p>
      )}

      {store.includeArchived ? (
        <TrashCaseList items={groups.flatMap(group => group.items)} store={store} emptyMessage={viewCases.length > 0 ? '絞り込み条件に一致する案件はありません。会社名や担当の条件を変更してください。' : 'ゴミ箱に案件はありません。'} />
      ) : viewCases.length === 0 ? (
        <p className="case-empty">
          会社一覧に案件はありません。「新しい案件を作る」から作成できます。削除した案件は「ゴミ箱」から復元できます。
        </p>
      ) : visible.length === 0 ? (
        <p className="case-empty">
          「{query}」に一致する会社はありません。
          {!store.includeArchived && 'ゴミ箱に入れていないか確かめてください。'}
        </p>
      ) : groups.length === 0 ? (
        <p className="case-empty">
          {activeFilter === 'none'
            ? '担当者なしの会社はありません。'
            : activeFilter === 'mine'
              ? '担当している会社はありません。'
              : 'この担当者の会社は、会社名の絞り込みに当たりません。'}
          年分の一覧で、年分ごとに担当者を選べます。
        </p>
      ) : (
        <ul className="case-list">{groups.map(renderGroup)}</ul>
      )}
      {deleting && <CaseDeleteDialog companyName={deleting.companyName} items={deleting.items} busy={busy} error={store.error}
        onCancel={() => {if (!busy) setDeleting(null);}}
        onSubmit={items => {void (async () => {
          const response = await act(() => store.archiveMany(items));
          if (response === null) return;
          setDeleting(null);setNotice(`${response.archived}件をゴミ箱へ移動しました。`);
        })();}} />}
    </section>
  );
}
