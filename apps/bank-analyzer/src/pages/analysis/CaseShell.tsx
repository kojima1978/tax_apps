// 案件の中の作業画面（取込・直接入力・取込の結果・自動分類のプレビュー・通帳有無一覧）の枠。
// 分析画面と同じ左のメニューを出したままにする。狭い画面では移動先のプルダウンだけを上に置き、取込・出力などは作業の後ろに出す

import { Link, Outlet, useLocation, useParams } from 'react-router-dom';
import { FolderOpen } from 'lucide-react';
import { useApiData } from '../../hooks/useApiData';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { api } from '../../lib/api';
import { CaseMenusBelow, GlobalCaseMenu, Sidebar } from './CaseSidebar';
import type { Dashboard } from './types';

const TITLES: [suffix: string, title: string][] = [
  ['/import/result', '取込の結果'],
  ['/import', '通帳データの取込'],
  ['/direct', '直接入力'],
  ['/classify', '自動分類のプレビュー'],
  ['/passbooks', '通帳有無一覧表'],
];

export function CaseShell() {
  const { caseId = '' } = useParams();
  const { pathname } = useLocation();
  const title = TITLES.find(([suffix]) => pathname.replace(/\/$/, '').endsWith(suffix))?.[1] ?? '';
  // 件数の印のため。画面が変わったら数え直す（取込の直後に増えている）
  const { data, error } = useApiData(`shell-${pathname}`, () => api.get<Dashboard>(`/cases/${caseId}/dashboard?tab=cleanup`));
  useDocumentTitle(data ? `${data.case.name}・${title}` : null);

  return (
    <div className="mx-auto max-w-[1600px] px-3 py-5 sm:px-4 print:max-w-none print:p-0">
      <nav aria-label="パンくずリスト" className="mb-4 print:hidden">
        <ol className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <li><Link to="/" className="flex items-center gap-1 font-medium text-blue-800 hover:underline"><FolderOpen size={16} aria-hidden="true" />案件一覧</Link></li>
          <li className="flex items-center gap-3 before:text-slate-400 before:content-['/']">
            <Link to={`/cases/${caseId}`} className="text-xl font-bold [overflow-wrap:anywhere] hover:underline">{data?.case.name ?? '案件'}</Link>
          </li>
          <li className="flex items-center gap-3 text-slate-600 before:text-slate-400 before:content-['/']"><span aria-current="page">{title}</span></li>
        </ol>
      </nav>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] print:block">
        {data?.noData ? (
          <aside aria-label="案件メニュー" className="max-lg:hidden lg:sticky lg:top-4 lg:self-start print:hidden"><GlobalCaseMenu /></aside>
        ) : data || error ? (
          <Sidebar caseId={Number(caseId)} dash={data} active={null} pageTitle={title} />
        ) : (
          <aside aria-label="案件メニュー" className="max-lg:hidden print:hidden" />
        )}
        <div className="min-w-0"><Outlet /></div>
        {data && <CaseMenusBelow caseId={data.noData ? null : Number(caseId)} />}
      </div>
    </div>
  );
}
