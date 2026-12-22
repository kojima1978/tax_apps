import { useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useLoad } from '../hooks/useLoad';
import { fetchWorkloads, indexWorkloads, type WorkloadIndex } from '../workload';
import type { WorkloadTotal } from '../orgStats';
import type { Staff } from '../types';
import { LinkTroubleNote } from './LinkTroubleNote';

// 部署・会社の画面で使う、人数（退職予定）と担当件数の読み込みと出し方

/** 台帳の全員（退職者を含む）と各アプリの担当件数。担当件数は待たずに画面を出す */
export function useOrgWorkload(): { staff: Staff[]; index: WorkloadIndex; loading: boolean; error: string | null } {
  const loadAll = useCallback(() => api.listStaff('all'), []);
  const staff = useLoad(loadAll);
  const workloads = useLoad(fetchWorkloads);
  const index = useMemo(() => indexWorkloads(workloads.data ?? []), [workloads.data]);
  // 読み込み前の空配列も同じものを返す（使う側の useMemo を毎回作り直させない）
  const list = useMemo(() => staff.data ?? [], [staff.data]);
  return {
    staff: list,
    index,
    loading: workloads.data === null || (staff.data === null && staff.error === null),
    error: staff.error,
  };
}

/** 部署・会社の画面の連携の注記。1つでも読めなければ合計は「—」 */
export function OrgLinkNote({ index, loading }: { index: WorkloadIndex; loading: boolean }) {
  const all = index.unreachable.length > 0 && index.unreachable.length === index.apps.length;
  return (
    <LinkTroubleNote
      unreachable={loading ? [] : index.unreachable}
      consequence={
        all
          ? '担当は「—」にしています。'
          : '担当の合計は出せないので「—」にしています（欠けたまま足すと少なく見えるため）。社員一覧では読めたアプリの分だけ出ています。'
      }
    />
  );
}

/** 在籍の人数に添える「うち退職予定 N名」。0なら出さない */
export function RetiringLink({ count, to }: { count: number; to: string }) {
  if (count === 0) return null;
  return (
    <Link
      to={to}
      onClick={(e) => e.stopPropagation()}
      className="mt-0.5 block text-xs text-orange-700 hover:underline sm:whitespace-nowrap"
      title="退職日が決まっていて、まだ在籍している人を社員一覧で見る"
    >
      {/* 狭い画面では「うち退職予定」と人数の間で折り返す */}
      <span className="whitespace-nowrap">うち退職予定</span> <span className="whitespace-nowrap">{count}名</span>
    </Link>
  );
}

/** 担当（進行中）の合計。退職予定の人の分と、退職した人に残っている分は分けて添える */
export function WorkloadSummary({ workload, loading, retiredTo }: { workload: WorkloadTotal; loading: boolean; retiredTo: string }) {
  if (loading) return <span className="text-slate-400">…</span>;
  if (workload === null) return <span className="text-slate-400" title="担当件数を読めないアプリがあるため、合計を出していません">—</span>;
  return (
    <>
      <span>{workload.active}件</span>
      {workload.retiring > 0 && (
        <span className="mt-0.5 block sm:whitespace-nowrap text-xs text-orange-700">うち退職予定の人 {workload.retiring}件</span>
      )}
      {workload.retired > 0 && (
        <Link
          to={retiredTo}
          onClick={(e) => e.stopPropagation()}
          className="mt-0.5 block sm:whitespace-nowrap text-xs font-medium text-red-700 hover:underline"
          title="退職した人にまだ残っている担当（進行中）。引き継ぎ先は各アプリで決めてください"
        >
          ほかに退職者の担当 {workload.retired}件
        </Link>
      )}
    </>
  );
}
