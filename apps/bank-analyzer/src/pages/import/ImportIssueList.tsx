// 取込の前に知らせる行の表と、その記録の保存（手順3の取込設定・確定前の確認・取込の結果で共用）

import { Download } from 'lucide-react';
import { exportFileName } from '../../../server/lib/exportFileName';
import { saveBlob } from '../../lib/api';
import { amountCell } from './amountCell';
import { ISSUE_LEVEL_LABEL, issueLogCsv, type ImportIssue } from './importIssues';

export function saveIssueLog(issues: readonly ImportIssue[], caseName: string) {
  saveBlob(new Blob(['﻿', issueLogCsv(issues), '\r\n'], { type: 'text/csv;charset=utf-8' }), exportFileName([caseName, '取込の確認'], 'csv'));
}

export function SaveIssueLogButton({ issues, caseName, className = '' }: { issues: readonly ImportIssue[]; caseName: string; className?: string }) {
  return (
    <button type="button" className={`btn btn-secondary btn-sm min-h-10 ${className}`} onClick={() => saveIssueLog(issues, caseName)}>
      <Download size={16} aria-hidden />
      記録を保存（Excel で開ける CSV）
    </button>
  );
}

type Props = {
  issues: readonly ImportIssue[];
  label: string;
  // 行を直しに行けるとき（手順3だけ）
  onEdit?: (issue: ImportIssue) => void;
};

export function ImportIssueList({ issues, label, onEdit }: Props) {
  const manyFiles = new Set(issues.map((i) => i.fileKey)).size > 1;
  return (
    <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
      <table className="w-full min-w-[40rem] text-sm" aria-label={label}>
        <thead className="sticky top-0 bg-slate-100 text-left text-xs text-slate-700">
          <tr>
            <th className="px-2 py-1.5 font-medium">扱い</th>
            <th className="px-2 py-1.5 font-medium">行</th>
            <th className="px-2 py-1.5 font-medium">日付</th>
            <th className="px-2 py-1.5 font-medium">摘要</th>
            <th className="px-2 py-1.5 text-right font-medium">出金</th>
            <th className="px-2 py-1.5 text-right font-medium">入金</th>
            <th className="px-2 py-1.5 font-medium">理由・前後の取引</th>
            {onEdit && <th className="px-2 py-1.5"><span className="sr-only">操作</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {issues.map((i) => (
            <tr key={`${i.fileKey}-${i.rowKey}`} className={i.level === 'skip' ? 'bg-red-50/60' : 'bg-amber-50/60'}>
              <td className="whitespace-nowrap px-2 py-1.5 align-top">
                <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${i.level === 'skip' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-900'}`}>
                  {ISSUE_LEVEL_LABEL[i.level]}
                </span>
              </td>
              <td className="whitespace-nowrap px-2 py-1.5 align-top tabular-nums">
                {manyFiles && <span className="block text-xs text-slate-600">{i.filename}</span>}
                {i.line}行目
              </td>
              <td className="px-2 py-1.5 align-top tabular-nums">{i.date || '（空欄）'}</td>
              <td className="px-2 py-1.5 align-top">{i.description || '（摘要なし）'}</td>
              <td className="whitespace-nowrap px-2 py-1.5 text-right align-top tabular-nums">{amountCell(i.amountOut)}</td>
              <td className="whitespace-nowrap px-2 py-1.5 text-right align-top tabular-nums">{amountCell(i.amountIn)}</td>
              <td className="px-2 py-1.5 align-top">
                <ul className={i.level === 'skip' ? 'text-red-800' : 'text-amber-900'}>
                  {i.reasons.map((m) => <li key={m}>{m}</li>)}
                </ul>
                <p className="mt-0.5 text-xs text-slate-600">前: {i.before ?? '（なし）'}</p>
                <p className="text-xs text-slate-600">次: {i.after ?? '（なし）'}</p>
              </td>
              {onEdit && (
                <td className="px-2 py-1.5 align-top">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(i)} aria-label={`${i.line}行目を編集`}>編集</button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
