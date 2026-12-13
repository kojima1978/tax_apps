// 案件一覧（Django: case-list / case-create / case-update / case-delete）。
// 作成・名前の変更・削除は別画面ではなくこの画面のダイアログで行う

import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Download, FileUp, FolderOpen, HelpCircle, Inbox, Pencil, Plus, Search, Trash2, DatabaseBackup, UserRound } from 'lucide-react';
import { ConfirmDialog, Dialog } from '../components/Dialog';
import { DownloadButton } from '../components/DownloadButton';
import { Menu } from '../components/Menu';
import { useNotice } from '../components/Notice';
import { useApiData } from '../hooks/useApiData';
import { api, errorMessage } from '../lib/api';
import { num, warekiFromDateTime } from '../lib/format';
import type { CaseAssignee, CaseSummary } from '../types';
import { CaseAssigneeDialog } from './CaseAssigneeDialog';
import { AssigneePicker } from '@/shared/staff-directory/AssigneePicker';
import { type AssigneeFilter, assigneeFilterPeople, assigneeMatches, parseAssigneeFilter, staffFilter } from '@/shared/staff-directory/assignee';
import { useOperator } from '@/shared/staff-directory/operator';

const SORTS = [
  { value: 'newest', label: '新しい順', compare: (a: CaseSummary, b: CaseSummary) => b.createdAt.localeCompare(a.createdAt) },
  { value: 'oldest', label: '古い順', compare: (a: CaseSummary, b: CaseSummary) => a.createdAt.localeCompare(b.createdAt) },
  { value: 'name', label: '名前順', compare: (a: CaseSummary, b: CaseSummary) => a.name.localeCompare(b.name, 'ja') },
  { value: 'unclassified', label: '未分類多い順', compare: (a: CaseSummary, b: CaseSummary) => b.unclassifiedCount - a.unclassifiedCount },
] as const;
type SortValue = (typeof SORTS)[number]['value'];

// 担当者での絞り込み。「自分の担当」はヘッダーで選んだ操作者（全アプリ共通）の台帳ID で見る
const ASSIGNEE_FILTER_KEY = 'bank-analyzer:case-assignee-filter';

// 社員台帳の「担当件数」から ?assignee=staff:<台帳ID> で開かれたときは、控えより URL を優先する
const ASSIGNEE_PARAM = 'assignee';

function readAssigneeFilter(): AssigneeFilter {
  const fromUrl = new URLSearchParams(window.location.search).get(ASSIGNEE_PARAM);
  if (fromUrl !== null) return parseAssigneeFilter(fromUrl);
  try {
    return parseAssigneeFilter(window.localStorage.getItem(ASSIGNEE_FILTER_KEY));
  } catch {
    return 'all';
  }
}

function CaseStatus({ c }: { c: CaseSummary }) {
  if (c.unclassifiedCount > 0)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
        <HelpCircle size={14} />
        未分類 {num(c.unclassifiedCount)}
      </span>
    );
  if (c.transactionCount > 0)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900">
        <CheckCircle2 size={14} />
        分類完了
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
      <Inbox size={14} />
      未取込
    </span>
  );
}

// 作成と名前の変更で同じダイアログを使う
function CaseNameDialog({ target, onClose, onSaved }: { target: CaseSummary | 'new' | null; onClose: () => void; onSaved: (id: number, created: boolean) => void }) {
  const notice = useNotice();
  const isNew = target === 'new';
  const { selected: me } = useOperator();
  const [name, setName] = useState('');
  // 作成時の担当者。'me' は「右上の操作者」（台帳の読み込みが後から終わっても追いつくよう、開いた時点で写さない）
  const [chosen, setChosen] = useState<CaseAssignee | null | 'me'>('me');
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openedFor, setOpenedFor] = useState<typeof target>(null);
  // 開くたびに入力欄を対象の名前に戻す
  if (target !== openedFor) {
    setOpenedFor(target);
    setName(target && target !== 'new' ? target.name : '');
    setChosen('me');
    setError(null);
  }
  const assignee = chosen === 'me' ? (me?.id ? { staffId: me.id, name: me.fullName } : null) : chosen;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (isNew) {
        const res = await api.post<{ case: { id: number }; message: string }>('/cases', { name, assignee });
        notice.success(res.message);
        onSaved(res.case.id, true);
      } else if (target) {
        await api.patch(`/cases/${target.id}`, { name });
        notice.success('案件を更新しました。');
        onSaved(target.id, false);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title={isNew ? '新規案件作成' : '案件名の編集'}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            キャンセル
          </button>
          <button type="submit" form="case-name-form" className="btn btn-primary" disabled={busy}>
            {isNew ? '作成する' : '更新する'}
          </button>
        </>
      }
    >
      <form
        id="case-name-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="label" htmlFor="case-name">
          案件名
        </label>
        <input id="case-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={255} required />
        {isNew && (
          <div className="mt-4">
            <span className="label">担当者</span>
            <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm">
              <span>
                {assignee ? assignee.name : <span className="text-slate-400">担当者なし</span>}
                {chosen === 'me' && assignee && <span className="ml-2 text-xs text-slate-500">（自分）</span>}
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPicking(true)}>
                変更
              </button>
            </div>
            {chosen === 'me' && !me && <p className="mt-1 text-xs text-slate-500">画面右上で操作者を選ぶと、自分が担当者として入ります。</p>}
          </div>
        )}
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      </form>
      {isNew && (
        <AssigneePicker
          open={picking}
          onClose={() => setPicking(false)}
          current={assignee}
          onPick={(a) => {
            setChosen(a);
            setPicking(false);
          }}
          subject="新しく作る案件の担当者"
        />
      )}
    </Dialog>
  );
}

export function CaseListPage() {
  const navigate = useNavigate();
  const notice = useNotice();
  const [params, setParams] = useSearchParams();
  const { data: cases, error, loading, reload } = useApiData('cases', () => api.get<CaseSummary[]>('/cases'));
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortValue>('newest');
  const [editing, setEditing] = useState<CaseSummary | null>(null);
  const [deleting, setDeleting] = useState<CaseSummary | null>(null);
  const [assigning, setAssigning] = useState<CaseSummary | null>(null);
  const [assigneeFilter, setAssigneeFilterState] = useState<AssigneeFilter>(readAssigneeFilter);
  const { selected: me, operators } = useOperator();
  const setAssigneeFilter = (value: AssigneeFilter) => {
    setAssigneeFilterState(value);
    try {
      window.localStorage.setItem(ASSIGNEE_FILTER_KEY, value);
    } catch {
      // 保存できなくてもこの画面では絞り込みを効かせる
    }
    // 選び直したら URL の指定は外す（残すと再読み込みで台帳から来たときの人に戻る）
    const url = new URL(window.location.href);
    if (url.searchParams.has(ASSIGNEE_PARAM)) {
      url.searchParams.delete(ASSIGNEE_PARAM);
      window.history.replaceState(window.history.state, '', url);
    }
  };
  // 名前は台帳の今の氏名を優先（改姓など）。台帳に居なければ選んだ時点の写し
  const assigneeName = (c: CaseSummary) => (c.assignee ? (operators.find((o) => o.id === c.assignee!.staffId)?.fullName ?? c.assignee.name) : '');
  const [busy, setBusy] = useState(false);

  // ヘッダーの「新規案件」は ?new=1 で来る（どの画面からでも同じ口で開けるように）
  const creating = params.get('new') === '1';
  const closeCreate = () => setParams({}, { replace: true });

  // 「担当者別」に出すのは実際に担当になっている人だけ。担当の案件が無くなった人を選んだままなら「すべて」へ戻す
  const filterPeople = useMemo(() => assigneeFilterPeople((cases ?? []).map((c) => c.assignee), operators), [cases, operators]);
  const activeFilter: AssigneeFilter =
    assigneeFilter.startsWith('staff:') && cases && !filterPeople.some((p) => staffFilter(p.staffId) === assigneeFilter) ? 'all' : assigneeFilter;

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('ja');
    const compare = SORTS.find((s) => s.value === sort)!.compare;
    const myId = me?.id ?? null;
    return (cases ?? [])
      .filter((c) => c.name.toLocaleLowerCase('ja').includes(q) && assigneeMatches(c.assignee, activeFilter, myId))
      .sort(compare);
  }, [cases, query, sort, activeFilter, me]);
  const filtered = query.trim() !== '' || activeFilter !== 'all';

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      const res = await api.delete<{ message: string }>(`/cases/${deleting.id}`);
      notice.success(res.message);
      setDeleting(null);
      reload();
    } catch (e) {
      notice.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <p className="text-sm text-slate-600">相続税通帳分析</p>
          <h1 className="text-2xl font-bold">案件一覧</h1>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setParams({ new: '1' })}>
          <Plus size={16} />新規案件作成
        </button>
      </div>

      <section className="card p-3 sm:p-5">

        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        {loading && !cases && <p className="py-8 text-center text-slate-500">読み込み中…</p>}

        {cases && cases.length === 0 && (
          <div className="py-12 text-center text-slate-500">
            <FolderOpen size={48} className="mx-auto mb-3 text-slate-300" />
            <p className="mb-4">まだ案件がありません。</p>
            <p className="text-xs">案件を作成後、CSVファイルから通帳データを取り込めます</p>
          </div>
        )}

        {cases && cases.length > 0 && (
          <>
            <div className="mb-2 flex flex-wrap gap-2">
              <div className="relative w-full sm:min-w-56 sm:flex-1">
                <Search size={16} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  className="input pl-8"
                  placeholder="案件名で検索"
                  aria-label="案件名で検索"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <select className="input w-auto" aria-label="案件の並び順" value={sort} onChange={(e) => setSort(e.target.value as SortValue)}>
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              <select
                className="input min-w-0 flex-1 sm:max-w-60"
                aria-label="担当者で絞り込み"
                value={activeFilter}
                onChange={(e) => setAssigneeFilter(parseAssigneeFilter(e.target.value))}
              >
                <option value="all">担当者: すべて</option>
                <option value="mine">{me ? `自分の担当（${me.fullName}）` : '自分の担当（操作者が未選択）'}</option>
                <option value="none">担当者なし</option>
                {filterPeople.length > 0 && (
                  <optgroup label="担当者別">
                    {filterPeople.map((p) => (
                      <option key={p.staffId} value={staffFilter(p.staffId)}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            {activeFilter === 'mine' && !me && (
              <p className="mb-2 text-xs text-amber-800">画面右上で操作者を選ぶと、その人が担当の案件だけを表示します。</p>
            )}
            <div className="mb-2 flex min-h-8 items-center gap-3 text-sm text-slate-600">
              <span role="status">
                {filtered ? `全${cases.length}件中 ${visible.length}件` : `全${cases.length}件`}
              </span>
              {filtered && (
                <button type="button" className="py-1 text-blue-800 underline underline-offset-2"
                  onClick={() => {
                    setQuery('');
                    setAssigneeFilter('all');
                  }}>
                  絞り込みを解除
                </button>
              )}
            </div>

            {visible.length === 0 ? (
              <div className="py-10 text-center text-slate-500">
                <p className="font-semibold">該当する案件はありません</p>
                <p className="text-xs">検索語や担当者の絞り込みを変更してお試しください。</p>
              </div>
            ) : (
              <div className="relative overflow-x-auto">
                <table className="table-base" aria-label="案件一覧">
                  <thead>
                    <tr>
                      <th>案件名</th>
                      <th>分類状況</th>
                      <th className="hidden sm:table-cell">担当者</th>
                      <th className="text-right">取引</th>
                      <th className="hidden text-right md:table-cell">口座</th>
                      <th className="hidden md:table-cell">作成日</th>
                      <th className="hidden lg:table-cell">更新日</th>
                      <th className="text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td>
                          <Link to={`/cases/${c.id}`} className="flex items-center gap-2 font-semibold text-blue-800 hover:underline">
                            <FolderOpen size={18} className="shrink-0 text-blue-500" />
                            {c.name}
                          </Link>
                        </td>
                        <td>
                          <CaseStatus c={c} />
                        </td>
                        <td className="hidden sm:table-cell">
                          <button
                            type="button"
                            className="-mx-1.5 rounded px-1.5 py-0.5 text-left hover:bg-slate-100 hover:text-blue-800"
                            title="担当者を変更"
                            aria-label={`${c.name}の担当者を変更（いま：${c.assignee ? assigneeName(c) : '未設定'}）`}
                            onClick={() => setAssigning(c)}
                          >
                            {c.assignee ? assigneeName(c) : <span className="text-slate-400">未設定</span>}
                          </button>
                        </td>
                        <td className="text-right tabular-nums">
                          {num(c.transactionCount)}
                          <small className="ml-0.5 text-slate-500">件</small>
                        </td>
                        <td className="hidden text-right tabular-nums md:table-cell">
                          {num(c.accountCount)}
                          <small className="ml-0.5 text-slate-500">口座</small>
                        </td>
                        <td className="hidden md:table-cell">{warekiFromDateTime(c.createdAt)}</td>
                        <td className="hidden lg:table-cell">{warekiFromDateTime(c.updatedAt)}</td>
                        <td>
                          <div className="flex items-center justify-end gap-1.5">
                            <Menu label={`${c.name}のその他の操作`}>
                              {(close) => (
                                <>
                                  <Link to={`/cases/${c.id}/import`} className="menu-item" role="menuitem">
                                    <FileUp size={16} />
                                    CSVを取り込む
                                  </Link>
                                  <button
                                    type="button"
                                    className="menu-item"
                                    role="menuitem"
                                    onClick={() => {
                                      close();
                                      setEditing(c);
                                    }}
                                  >
                                    <Pencil size={16} />
                                    案件名を編集
                                  </button>
                                  <button
                                    type="button"
                                    className="menu-item"
                                    role="menuitem"
                                    onClick={() => {
                                      close();
                                      setAssigning(c);
                                    }}
                                  >
                                    <UserRound size={16} />
                                    担当者を設定
                                  </button>
                                  <hr className="my-1 border-slate-200" />
                                  <button
                                    type="button"
                                    className="menu-item text-red-700"
                                    role="menuitem"
                                    onClick={() => {
                                      close();
                                      setDeleting(c);
                                    }}
                                  >
                                    <Trash2 size={16} />
                                    案件を削除
                                  </button>
                                </>
                              )}
                            </Menu>
                            <Link to={`/cases/${c.id}`} className="btn btn-secondary btn-sm">
                              開く
                              <ArrowRight size={14} />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <DownloadButton path="/backups/export" className="btn btn-secondary btn-sm">
          <Download size={16} />全案件をJSON書き出し
        </DownloadButton>
        <Link to="/import-json" className="btn btn-secondary btn-sm">
          <DatabaseBackup size={16} />JSONから復元
        </Link>
      </div>

      <CaseNameDialog
        target={creating ? 'new' : editing}
        onClose={() => (creating ? closeCreate() : setEditing(null))}
        onSaved={(id, created) => {
          if (created) navigate(`/cases/${id}`);
          else {
            setEditing(null);
            reload();
          }
        }}
      />

      <CaseAssigneeDialog
        target={assigning}
        onClose={() => setAssigning(null)}
        onSaved={() => {
          setAssigning(null);
          reload();
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        title="案件の削除"
        confirmLabel="削除する"
        danger
        busy={busy}
      >
        <p className="font-semibold">案件「{deleting?.name}」を削除しますか？</p>
        <p className="mt-2 text-slate-600">この操作は元に戻せません。この案件に関連する全ての取引データも同時に削除されます。</p>
      </ConfirmDialog>
    </div>
  );
}
