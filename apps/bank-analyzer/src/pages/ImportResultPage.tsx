// 取込の結果（依頼25）。取込ウィザード・直接入力の確定のあとに開く。
// 中身は確定の応答の summary（server/lib/import/summary.ts）をそのまま見せるだけで、ここでは数え直さない。
// 件数のリンクは取引一覧（?tab=all）へ、今回の取込の ID の範囲と同じ判定の条件を付けて移る
// （移った先の件数が同じになる。判定は server/lib/aggregate.ts の hasMark と summary.ts で揃えてある）。
//
// 履歴は持たない: 結果はこのタブの sessionStorage に案件ごとに直前の1回分だけ（lastImport.ts）。

import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, ChevronDown, FileUp } from 'lucide-react';
import { Breadcrumb } from '../components/Layout';
import { useApiData } from '../hooks/useApiData';
import { UndoImport } from './import/UndoImport';
import { api } from '../lib/api';
import { num, signedNum, warekiShort, warekiYearAbbr } from '../lib/format';
import type { CaseDetail } from '../types';
import { GIFT_CATEGORY, UNCATEGORIZED } from '../../server/lib/categories';
import { GAP_DAYS } from '../../server/lib/import/summary';
import { ImportIssueList, SaveIssueLogButton } from './import/ImportIssueList';
import { clearLastImport, loadLastImport, saveLastImport, txListLink, type ImportSummary } from './import/lastImport';
import { PatternLearningCandidates } from './import/PatternLearningCandidates';

type Account = ImportSummary['accounts'][number];

const accountName = (a: Account) => [a.bankName, a.branchName, a.accountType, a.accountNumber].filter(Boolean).join(' ') || '（口座なし）';
const period = (p: { from: string; to: string }) => (p.from === p.to ? warekiShort(p.from) : `${warekiShort(p.from)}〜${warekiShort(p.to)}`);
const yearLabel = (y: number) => `${warekiYearAbbr(y)}（${y}年）`;

// 件数とリンク。0件ならリンクにしない（移っても空の一覧になるだけ）
function CountLink({ to, count, unit = '件' }: { to: string; count: number; unit?: string }) {
  if (count === 0) return <span className="text-slate-500 tabular-nums">0{unit}</span>;
  return (
    <Link to={to} className="font-semibold text-blue-700 tabular-nums underline underline-offset-2">
      {num(count)}
      {unit}
    </Link>
  );
}

// 画面では必要なところだけ開き、印刷時は内訳も含める。
function Breakdown({ title, children }: { title: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="card">
      <button type="button" className="flex w-full items-center justify-between gap-2 rounded-lg p-4 text-left hover:bg-slate-50"
        aria-controls={id} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="min-w-0 flex-1 font-medium">{title}</span>
        <ChevronDown size={18} aria-hidden="true" className={`shrink-0 print:hidden ${open ? 'rotate-180' : ''}`} />
      </button>
      <div id={id} className={`border-t border-slate-100 px-4 py-2 print:block ${open ? '' : 'hidden'}`}>{children}</div>
    </div>
  );
}

// 見出しと値の2列（390px でも折り返さずに読めるように、値は右寄せ）
function Rows({ items }: { items: { label: ReactNode; value: ReactNode; hint?: ReactNode }[] }) {
  return (
    <dl className="divide-y divide-slate-100 text-sm">
      {items.map((it, i) => (
        <div key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
          <dt className="min-w-0">
            {it.label}
            {it.hint && <span className="block text-xs text-slate-500">{it.hint}</span>}
          </dt>
          <dd className="ml-auto text-right">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function CategoryBreakdown({ summary, unclassifiedLink }: { summary: ImportSummary; unclassifiedLink: string }) {
  const { categories, imported } = summary;
  const classified = imported - categories.uncategorized;
  const sources = [
    { label: 'AI・CSVの分類を採用', count: categories.csv },
    { label: 'アプリが自動分類', count: categories.auto },
    { label: '手動で分類', count: categories.manual },
    { label: '分類名を読み替え', count: categories.remap },
  ].filter(source => source.count > 0);

  return (
    <Breakdown title={<>
      <span className="flex flex-wrap justify-between gap-1">
        <span>分類の内訳</span>
        <span className="text-sm text-slate-600">取込時点の{num(imported)}件</span>
      </span>
      <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
        <span className="text-emerald-800">分類済み {num(classified)}件</span>
        <span className={categories.uncategorized ? 'text-amber-900' : 'text-slate-600'}>未分類 {num(categories.uncategorized)}件</span>
      </span>
      <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-amber-300 print:hidden">
        <span className="block h-full bg-emerald-600" style={{ width: `${classified / imported * 100}%` }} />
      </span>
    </>}>
      <Rows items={sources.map(({ label, count }) => ({ label, value: <strong className="tabular-nums">{num(count)}件</strong> }))} />
      {categories.uncategorized > 0 && (
        <Link to={unclassifiedLink} className="my-1 flex min-h-11 items-center justify-between gap-2 rounded-md bg-blue-50 px-3 text-sm font-medium text-blue-800 hover:bg-blue-100 print:hidden">
          今回の未分類を確認する<ArrowRight size={16} aria-hidden="true" />
        </Link>
      )}
    </Breakdown>
  );
}

export function ImportResultPage() {
  const { caseId = '' } = useParams();
  const { data } = useApiData(`case-${caseId}`, () => api.get<{ case: CaseDetail }>(`/cases/${caseId}`));
  const [removed, setRemoved] = useState(0);
  const [last, setLast] = useState(() => loadLastImport(caseId));
  useEffect(() => { window.scrollTo(0, 0); }, [caseId]);
  const caseName = data?.case.name ?? '案件';
  const crumbs = [{ label: '案件一覧', to: '/' }, { label: caseName, to: `/cases/${caseId}` }, { label: '取込の結果' }];

  if (!last) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-6">
        <Breadcrumb items={crumbs} />
        <h1 className="mb-3 text-xl font-bold">取込の結果</h1>
        <div className="card space-y-3 p-4 text-sm text-slate-600">
          {removed > 0 ? <>
            <p role="status" className="font-semibold">今回取り込んだ取引{num(removed)}件を削除しました。</p>
            <Link className="block text-blue-800 underline" to={`/cases/${caseId}?tab=cleanup&tool=range`}>削除した取引の復元画面を開く</Link>
          </> : <p>このタブに直前の取込結果はありません。登録済みの取引は取引一覧で確認できます。</p>}
          <Link to={`/cases/${caseId}?tab=all`} className="btn btn-primary">取引一覧を見る</Link>
        </div>
      </div>
    );
  }

  const s = last.summary;
  const learningCandidates = s.learningCandidates ?? [];
  const candidateSaved = (key: string) => {
    setLast((current) => {
      if (!current) return current;
      const next = {
        ...current,
        summary: { ...current.summary, learningCandidates: (current.summary.learningCandidates ?? []).filter((candidate) => candidate.key !== key) },
      };
      saveLastImport(caseId, next);
      return next;
    });
  };
  const dismissCandidates = (keys: readonly string[]) => {
    setLast((current) => {
      if (!current) return current;
      const dismissed = (current.summary.learningCandidates ?? []).filter((candidate) => keys.includes(candidate.key));
      const next = {
        ...current,
        summary: { ...current.summary, learningCandidates: (current.summary.learningCandidates ?? []).filter((candidate) => !keys.includes(candidate.key)) },
        dismissedLearningCandidates: [...(current.dismissedLearningCandidates ?? []), ...dismissed],
      };
      saveLastImport(caseId, next);
      return next;
    });
  };
  const restoreCandidate = (key: string) => {
    setLast((current) => {
      if (!current) return current;
      const restored = (current.dismissedLearningCandidates ?? []).find((candidate) => candidate.key === key);
      if (!restored) return current;
      const next = {
        ...current,
        summary: { ...current.summary, learningCandidates: [...(current.summary.learningCandidates ?? []), restored] },
        dismissedLearningCandidates: (current.dismissedLearningCandidates ?? []).filter((candidate) => candidate.key !== key),
      };
      saveLastImport(caseId, next);
      return next;
    });
  };
  const list = (extra: Parameters<typeof txListLink>[2] = {}) => txListLink(caseId, s, extra);
  const byAccount = (a: Account) => ({ ...(a.bankName ? { bank: a.bankName } : {}), account: a.accountNumber });
  const balanceErrors = s.accounts.reduce((n, a) => n + a.balanceErrors, 0);
  const at = new Date(last.at);
  // at は UTC の ISO 文字列。日付もこの PC の時刻で組む（そのまま切ると朝9時前は前の日になる）
  const pad = (n: number) => String(n).padStart(2, '0');
  const atLabel = Number.isNaN(at.getTime())
    ? ''
    : `${warekiShort(`${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`)} ${pad(at.getHours())}:${pad(at.getMinutes())}`;

  const errorIds = s.accounts.flatMap((a) => a.balanceErrorIds);
  const checks = [
    { label: '残高差', count: balanceErrors, to: list({ id: errorIds }), hint: balanceErrors > errorIds.length ? `一覧に表示できるのは${num(errorIds.length)}件です` : '計算上の残高と異なる取引' },
    { label: '未分類', count: s.categories.uncategorized, to: list({ category: UNCATEGORIZED }) },
    { label: '付箋あり', count: s.attention.flagged, to: list({ mark: 'flagged' }) },
    { label: '相手が見つからない通帳間移動', count: s.attention.transferUnmatched, to: list({ mark: 'transfer_unmatched' }) },
    { label: '多額の取引', count: s.attention.large, to: list({ mark: 'large' }), hint: '設定の「多額の基準」以上' },
    { label: '贈与の候補', count: s.attention.gift, to: list({ category: GIFT_CATEGORY }) },
    { label: 'メモあり', count: s.attention.memo, to: list({ mark: 'memo' }) },
  ].filter((item) => item.count > 0);
  const review = s.review;
  const reviewItems = review ? [
    { label: '繰越など取引以外の行', count: review.skippedRows },
    { label: '修正した行', count: review.problemFixed },
    { label: 'そのまま承認した行', count: review.problemAccepted },
    { label: '要確認のうち除外した行', count: review.problemRemoved },
  ].filter((item) => item.count > 0) : [];

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-5 [overflow-wrap:anywhere]">
      <Breadcrumb items={crumbs} />
      <section className="card space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <CheckCircle2 className="shrink-0 text-emerald-700" aria-hidden="true" />
            {s.imported ? `${num(s.imported)}件の取引を取り込みました` : '新しい取引はありませんでした'}
          </h1>
          {atLabel && <time className="text-xs text-slate-600" dateTime={last.at}>{atLabel}</time>}
        </div>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
          <span>{num(s.files)}ファイル</span>
          {s.accounts.length > 0 && <span>{num(s.accounts.length)}口座に登録</span>}
          <span>重複で除外 {num(s.skipped)}件</span>
        </p>
        {reviewItems.length > 0 && <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-2 text-sm text-slate-600">
          {reviewItems.map(({ label, count }) => <li key={label}>{label} {num(count)}行</li>)}
        </ul>}
        <div className="flex flex-wrap gap-2 print:hidden [&>a]:min-h-11 max-sm:[&>a]:w-full">
          {s.imported > 0 && <Link to={list()} className="btn btn-primary">今回の取引を見る<ArrowRight size={16} aria-hidden="true" /></Link>}
          <Link to={`/cases/${caseId}/import`} className="btn btn-secondary"><FileUp size={16} aria-hidden="true" />続けて取り込む</Link>
          <Link to={`/cases/${caseId}`} className={`btn ${s.imported ? 'btn-secondary' : 'btn-primary'}`}>分析・分類へ</Link>
        </div>
      </section>

      {last.issues && last.issues.length > 0 && <section className="card space-y-2 p-4 text-sm" aria-label="取込前に確認した行">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">取込前に確認した行 <span className="font-normal text-slate-600">{num(last.issues.length)}行</span></h2>
          <SaveIssueLogButton issues={last.issues} caseName={caseName} className="print:hidden" />
        </div>
        <p className="text-slate-600">「取り込まない」の行は登録していません。直したファイルを取り込み直すか、取引一覧で入力してください。</p>
        <ImportIssueList issues={last.issues} label="取込前に確認した行" />
      </section>}

      {checks.length > 0 && <section aria-label="今回の取引を絞り込む">
        <h2 className="mb-2 font-semibold">今回の取引を絞り込む</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {checks.map(({ label, count, to, hint }) => (
            <Link key={label} to={to} className="card flex items-center gap-2 px-3 py-2.5 text-sm text-blue-800 hover:border-blue-400 hover:bg-blue-50">
              <span className="flex-1">{label}{hint && <span className="block text-xs text-slate-600">{hint}</span>}</span>
              <strong className="tabular-nums">{num(count)}件</strong><ArrowRight size={16} aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>}

      {s.accounts.length > 0 && <section className="space-y-2" aria-label="口座別の内訳">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">口座別の内訳 <span className="text-sm font-normal text-slate-600">{num(s.accounts.length)}口座</span></h2>
          <Link to={`/cases/${caseId}/passbooks`} className="text-sm text-blue-800 underline print:hidden">通帳有無一覧表</Link>
        </div>
        {s.accounts.map((a) => (
          <Breakdown key={a.id} title={<>
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0 break-words">{accountName(a)}</span>
              <strong className="shrink-0 tabular-nums">{num(a.count)}件</strong>
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-normal text-slate-600">
              <span>{period(a.period)}</span>
              {!a.before && <span className="text-emerald-800">新規口座</span>}
            </span>
            {(a.balanceErrors > 0 || a.overlap || a.gaps.length > 0 || a.emptyYears.length > 0) && (
              <span className="mt-2 flex flex-wrap gap-2 text-xs">
                {a.balanceErrors > 0 && <span className="rounded bg-amber-50 px-2 py-1 text-amber-900">残高差 {num(a.balanceErrors)}件</span>}
                {(a.gaps.length > 0 || a.emptyYears.length > 0) && <span className="rounded bg-amber-50 px-2 py-1 text-amber-900">取引の空白期間あり</span>}
                {a.overlap && <span className="rounded bg-slate-100 px-2 py-1 text-slate-700">取込済み期間と重複</span>}
              </span>
            )}
          </>}>
            <Rows
              items={[
                { label: '出金計', value: <span className="tabular-nums">{num(a.totalOut)}円</span> },
                { label: '入金計', value: <span className="tabular-nums">{num(a.totalIn)}円</span> },
                {
                  label: '最後の残高',
                  value: a.lastBalance ? <span className="tabular-nums">{signedNum(a.lastBalance.amount)}円</span> : <span className="text-slate-500">残高の記載なし</span>,
                  hint: a.lastBalance ? `${warekiShort(a.lastBalance.date)} 時点` : undefined,
                },
              ]}
            />
            {a.count > 0 && <Link to={list(byAccount(a))} className="my-1 flex min-h-11 items-center justify-between gap-2 rounded-md bg-blue-50 px-3 text-sm font-medium text-blue-800 hover:bg-blue-100 print:hidden">
              今回の取引を見る（{num(a.count)}件）<ArrowRight size={16} aria-hidden="true" />
            </Link>}
            {a.balanceErrors > 0 && <div className="my-2 rounded-lg bg-amber-50 px-3 text-amber-900">
              <Rows items={[{
                label: '残高差のある取引',
                value: <CountLink to={list({ id: a.balanceErrorIds })} count={a.balanceErrors} />,
                hint: a.balanceErrors > a.balanceErrorIds.length ? `一覧で開けるのは先頭の${num(a.balanceErrorIds.length)}件まで` : undefined,
              }]} />
            </div>}
            {a.before && <Rows items={[
              { label: `取込前の期間（${num(a.before.count)}件）`, value: period(a.before) },
              ...(a.overlap ? [{ label: '重複する期間', value: period(a.overlap) }] : []),
            ]} />}
            {a.gaps.length > 0 && <div className="py-2 text-sm text-amber-900">
              <p><AlertTriangle size={16} className="mr-1 inline" aria-hidden="true" />{GAP_DAYS}日を超えて取引がない期間です。通帳に抜けがないか確認してください。</p>
              {a.gaps.map((g) => <p key={g.from}>{period(g)}（{num(g.days)}日）</p>)}
            </div>}
            {a.emptyYears.length > 0 && <p className="py-2 text-sm text-amber-900">取引のない年　{a.emptyYears.map(yearLabel).join('、')}</p>}
          </Breakdown>
        ))}
      </section>}

      {s.imported > 0 && <CategoryBreakdown summary={s} unclassifiedLink={list({ category: UNCATEGORIZED })} />}

      <PatternLearningCandidates caseId={caseId} candidates={learningCandidates} dismissed={last.dismissedLearningCandidates ?? []} onSaved={candidateSaved} onDismiss={dismissCandidates} onRestore={restoreCandidate} />

      <nav aria-label="案件全体の確認" className="flex flex-wrap items-center gap-3 text-sm print:hidden">
        <span className="text-slate-600">案件全体を見る</span>
        <Link to={`/cases/${caseId}?tab=flagged`} className="text-blue-800 underline">質問候補</Link>
        <Link to={`/cases/${caseId}?tab=unclassified`} className="text-blue-800 underline">未分類</Link>
        <Link to={`/cases/${caseId}?tab=transfers`} className="text-blue-800 underline">資金移動フロー</Link>
      </nav>
      {s.imported > 0 && s.idFrom !== null && s.idTo !== null && (
        <UndoImport key={caseId} caseId={caseId} at={atLabel} count={s.imported} startId={s.idFrom} endId={s.idTo}
          referenceDate={data?.case.referenceDate ?? null} onRemoved={(count) => {
            clearLastImport(caseId);
            setRemoved(count);
            setLast(null);
          }} />
      )}
    </div>
  );
}
