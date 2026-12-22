// 概要タブ（Django: analysis.html の overview）。基準日・分析対象期間・数字のまとめ・次に行う作業・
// 口座一覧・月次入出金・相続税の検討（InheritanceReview.tsx）。
//
// Django 版との違い（直したもの）:
// - 基準日の保存に失敗しても黙っていた。理由を出す
// - 基準日を変えてもグラフは古いまま（相続開始月以降の除外は読み込み時に決まる）だった。読み直す

import { useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowDownLeft, ArrowRight, ArrowUpRight, Bookmark, Calculator, CalendarDays, CheckCircle2, ChevronDown, Pencil, Trash2, X } from 'lucide-react';
import { accountLabel } from '../../../server/lib/accountIdentity';
import { ConfirmDialog } from '../../components/Dialog';
import { DownloadButton } from '../../components/DownloadButton';
import { useNotice } from '../../components/Notice';
import { useAction } from '../../hooks/useAction';
import { api } from '../../lib/api';
import { dateOrDash, num, signedNum, warekiMonthShort, warekiShort } from '../../lib/format';
import { HOLDER_ROLE_LABEL } from '../../../server/lib/holder';
import { AccountHolderDialog } from './AccountHolderDialog';
import { InheritanceReview } from './InheritanceReview';
import { MonthlyChart } from './MonthlyChart';
import type { DashboardSummary, OverviewData } from './types';
import { WarekiHint } from './txParts';

type Props = { dash: DashboardSummary & OverviewData; reload: () => void };

const SECTIONS = [
  { id: 'accountList', label: '登録口座一覧' },
  { id: 'monthlySection', label: '月次入出金' },
  { id: 'inheritanceReview', label: '相続税の検討' },
];

// 畳んである口座一覧は開いてから移る
const jumpTo = (id: string) => {
  const target = document.getElementById(id);
  if (target instanceof HTMLDetailsElement) target.open = true;
  target?.scrollIntoView({ block: 'start' });
};

export function OverviewTab({ dash, reload }: Props) {
  const caseId = dash.case.id;
  const [editingDate, setEditingDate] = useState(false);
  const dateInput = useRef<HTMLInputElement>(null);
  // ページの下の「基準日を設定」から、上の入力欄を開いてそこへ移る
  const openDateEditor = () => {
    flushSync(() => setEditingDate(true));
    dateInput.current?.scrollIntoView({ block: 'center' });
    dateInput.current?.focus({ preventScroll: true });
  };
  return (
    <div className="space-y-4">
      <div className="card grid md:grid-cols-2">
        <ReferenceDate caseId={caseId} value={dash.case.referenceDate} onSaved={reload} editing={editingDate} setEditing={setEditingDate} inputRef={dateInput} />
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-4 py-3 text-sm md:border-t-0 md:border-l" aria-label="分析対象期間">
          <span className="flex items-center gap-1 font-medium text-slate-500">
            <CalendarDays size={14} aria-hidden="true" />
            分析対象期間
          </span>
          <strong>
            {dash.earliestTransactionDate && dash.latestTransactionDate
              ? `${warekiShort(dash.earliestTransactionDate)}〜${warekiShort(dash.latestTransactionDate)}`
              : '日付未設定'}
          </strong>
          <span className="ml-auto rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">全{num(dash.totalTxCount)}件</span>
        </div>
      </div>

      <nav aria-label="このページの内容" className="flex flex-wrap items-center gap-2 text-sm print:hidden">
        <span className="text-slate-500">このページの内容</span>
        {SECTIONS.map(({ id, label }) => (
          <button key={id} type="button" className="btn btn-secondary btn-sm" onClick={() => jumpTo(id)}>
            <ArrowDown size={14} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>

      <NextStep dash={dash} />
      <Kpis dash={dash} />
      <AccountList caseId={caseId} accounts={dash.accountSummary} onDeleted={reload} />

      <section id="monthlySection" className="card scroll-mt-4 p-4" aria-labelledby="monthlyHeading">
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="monthlyHeading" className="font-semibold">
              月次入出金
            </h2>
            <p className="text-xs text-slate-500">
              {dash.case.referenceDate
                ? `相続開始月（${warekiMonthShort(dash.case.referenceDate)}）以降を除外し、前月までを表示しています。棒を押すとその期間の取引一覧へ移ります`
                : '棒を押すとその期間の取引一覧へ移ります'}
            </p>
          </div>
          <DownloadButton path={`/cases/${caseId}/export/xlsx/monthly`}>表をExcel出力</DownloadButton>
        </div>
        <MonthlyChart data={dash.chartMonthly} />
      </section>

      <InheritanceReview caseId={caseId} review={dash.inheritanceReview} onFlagged={reload} onSetReferenceDate={openDateEditor} />
    </div>
  );
}

function ReferenceDate({
  caseId,
  value,
  onSaved,
  editing,
  setEditing,
  inputRef,
}: {
  caseId: number;
  value: string | null;
  onSaved: () => void;
  editing: boolean;
  setEditing: (editing: boolean) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const notice = useNotice();
  const { busy, run } = useAction();
  const [draft, setDraft] = useState(value ?? '');

  const save = async (referenceDate: string) => {
    const res = await run('save', () => api.put<{ message: string }>(`/cases/${caseId}/reference-date`, { referenceDate }));
    if (!res) return;
    notice.success(res.message);
    setEditing(false);
    setDraft(referenceDate);
    onSaved();
  };

  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span className="text-sm font-medium text-slate-500">基準日（相続開始日）</span>
      {editing ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft) void save(draft);
          }}
        >
          <input ref={inputRef} type="date" className="input w-auto" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="基準日" required />
          <WarekiHint date={draft} />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy !== null || !draft}>
            保存
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(false)}>
            キャンセル
          </button>
        </form>
      ) : (
        <div className="flex items-center gap-2">
          {value ? (
            <span className="rounded bg-blue-700 px-2 py-0.5 text-sm text-white">{warekiShort(value)}</span>
          ) : (
            <span className="text-sm text-slate-500">未設定</span>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label="基準日を変更"
            title="変更"
            onClick={() => {
              setDraft(value ?? '');
              setEditing(true);
            }}
          >
            <Pencil size={14} />
          </button>
          {value && (
            <button type="button" className="btn btn-outline-danger btn-sm" aria-label="基準日をクリア" title="クリア" onClick={() => save('')} disabled={busy !== null}>
              <X size={14} />
            </button>
          )}
        </div>
      )}
      <span className="text-xs text-slate-500">設定すると、取引の日付に「前・当・後」の印が付き、ページの下に「相続税の検討」が出ます。</span>
    </div>
  );
}

function Kpis({ dash }: { dash: DashboardSummary & OverviewData }) {
  const items = [
    { label: '総入金', icon: ArrowDownLeft, value: `${num(dash.totalIn)}円`, tone: 'text-blue-700', note: `入金のある取引 ${num(dash.incomingTxCount)}件` },
    { label: '総出金', icon: ArrowUpRight, value: `${num(dash.totalOut)}円`, tone: 'text-red-600', note: `出金のある取引 ${num(dash.outgoingTxCount)}件` },
    {
      label: '収支差額',
      icon: Calculator,
      value: `${signedNum(dash.netFlow)}円`,
      tone: dash.netFlow < 0 ? 'text-red-600' : 'text-emerald-700',
      note: '入金 − 出金',
    },
    { label: '分類進捗', icon: CheckCircle2, value: `${dash.classifiedPct}%`, tone: '', note: `${num(dash.classifiedCount)} / ${num(dash.totalTxCount)}件` },
    { label: '要確認', icon: Bookmark, value: `${num(dash.flaggedCount)}件`, tone: '', note: '付箋付き取引' },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" aria-label="案件のまとめ">
      {items.map(({ label, icon: Icon, value, tone, note }) => (
        <article key={label} className="card p-3">
          <span className="flex items-center gap-1 text-xs font-medium text-slate-500">
            <Icon size={14} />
            {label}
          </span>
          <strong className={`mt-1 block text-lg tabular-nums ${tone}`}>{value}</strong>
          <small className="text-xs text-slate-500">{note}</small>
        </article>
      ))}
    </div>
  );
}

function NextStep({ dash }: { dash: DashboardSummary }) {
  const step = dash.unclassifiedCount
    ? {
        title: `${num(dash.unclassifiedCount)}件の未分類取引を確認`,
        text: dash.suggestionsCount ? `分類候補が${num(dash.suggestionsCount)}件あります。候補から進めると効率的です。` : '摘要ごとにまとめて分類できます。',
        tab: dash.suggestionsCount ? 'ai' : 'unclassified',
        action: dash.suggestionsCount ? '分類候補を開く' : '未分類を開く',
      }
    : dash.flaggedCount
      ? { title: `${num(dash.flaggedCount)}件の付箋を確認`, text: '確認事項やメモが残っている取引を整理しましょう。', tab: 'flagged', action: '質問候補を開く' }
      : null;
  return (
    <section className={`card border-l-4 border-l-emerald-500 ${step ? 'p-4' : 'px-3 py-2'}`} aria-labelledby="nextStepHeading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {step && <span className="text-xs font-semibold text-emerald-700">次に行う作業</span>}
          <h2 id="nextStepHeading" className={step ? 'text-base font-semibold' : 'text-sm text-slate-600'}>
            {step?.title ?? '主要な確認作業は完了しています'}
          </h2>
          {step && <p className="text-sm text-slate-600">{step.text}</p>}
        </div>
        {step && (
          <Link to={`?tab=${step.tab}`} className="btn btn-success">
            {step.action}
            <ArrowRight size={16} />
          </Link>
        )}
      </div>
    </section>
  );
}

function AccountList({ caseId, accounts, onDeleted }: { caseId: number; accounts: OverviewData['accountSummary']; onDeleted: () => void }) {
  const notice = useNotice();
  const { busy, run } = useAction();
  // 消す相手は口座の主キーで持つ（口座番号は案件の中でも重なりうる）
  const [target, setTarget] = useState<OverviewData['accountSummary'][number] | null>(null);
  const [editing, setEditing] = useState<OverviewData['accountSummary'][number] | null>(null);
  const heirCount = accounts.filter((a) => a.holderRole === 'heir').length;

  const remove = async () => {
    if (target === null) return;
    const res = await run('delete', () => api.post<{ message: string }>(`/cases/${caseId}/accounts/delete`, { accountId: target.id }));
    setTarget(null);
    if (!res) return;
    notice.success(res.message);
    onDeleted();
  };

  return (
    <details id="accountList" className="card group scroll-mt-4 p-4">
      <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold">
        登録口座一覧
        <span className="rounded bg-slate-500 px-2 py-0.5 text-xs font-normal text-white">{accounts.length}口座</span>
        {heirCount > 0 && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-800">うち相続人 {heirCount}口座</span>}
        <ChevronDown size={16} className="ml-auto transition-transform group-open:rotate-180" />
      </summary>
      <div className="relative mt-3 overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>銀行名</th>
              <th>支店名</th>
              <th>口座番号</th>
              <th>種別</th>
              <th>名義人</th>
              <th className="text-right">取引件数</th>
              <th>最終取引</th>
              <th>
                <span className="sr-only">操作</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id}>
                <td>{a.bankName || '－'}</td>
                <td>{a.branchName || '－'}</td>
                <td className="font-semibold">{a.accountNumber}</td>
                <td>{a.accountType || '－'}</td>
                <td>
                  <span className="flex items-center gap-1.5">
                    {a.holderRole === 'heir' && <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">{HOLDER_ROLE_LABEL.heir}</span>}
                    <span>{a.holder || '－'}</span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm ml-auto"
                      aria-label={`口座 ${accountLabel(a)} の名義を直す`}
                      title="名義（被相続人／相続人）を直す"
                      onClick={() => setEditing(a)}
                    >
                      <Pencil size={14} />
                    </button>
                  </span>
                </td>
                <td className="text-right tabular-nums">{num(a.count)}件</td>
                <td>{dateOrDash(a.lastDate)}</td>
                <td className="text-right">
                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm"
                    aria-label={`口座 ${accountLabel(a)} の全取引を削除`}
                    title="この口座の取引を全て削除"
                    onClick={() => setTarget(a)}
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {heirCount === 0 && (
        <p className="mt-2 text-xs text-slate-500">
          相続人の通帳も取り込んだときは、その口座の名義を「相続人」にすると、資金移動を相続人ごとに集計します（鉛筆のボタン）。
        </p>
      )}
      <AccountHolderDialog caseId={caseId} account={editing} accounts={accounts} onClose={() => setEditing(null)} onSaved={onDeleted} />
      <ConfirmDialog open={target !== null} onClose={() => setTarget(null)} onConfirm={remove} title="口座データの削除" confirmLabel="削除" danger busy={busy !== null}>
        口座「{target ? accountLabel(target) : ''}」の取引を全て削除しますか？この操作は取り消せません。
      </ConfirmDialog>
    </details>
  );
}
