import { useEffect, useRef } from 'react';
import { AlertCircle } from 'lucide-react';
import { missingColumnsOf, type ImportErrorDict } from '../../../server/lib/import/errors';
import { ReplaceFile } from '../../components/FileDrop';
import { HeaderFixHelp } from './HeaderFixHelp';

export type ParseFailure = {
  message: string;
  details: (ImportErrorDict & { fileIndex?: number }) | null;
};

type Props = ParseFailure & {
  files: File[];
  accept: string;
  onReplace?: (files: File[]) => void;
  onShowGuide: () => void;
};

export function ImportErrorBox({ message, details, files, accept, onReplace, onShowGuide }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'nearest' });
  }, [details, message]);

  const columns = details && missingColumnsOf(details);
  const index = details?.fileIndex ?? (files.length === 1 ? 0 : -1);
  const file = files[index];
  const ai = !onReplace;
  const excel = details?.tried_encodings?.includes('excel_binary_forced');
  const heading = columns ? `「${columns.missing.join('」「')}」の列がありません`
    : details?.type === 'encoding' ? (excel ? 'Excelファイルを開けませんでした' : '文字コードを読み取れませんでした')
    : details && file ? details.message : message;
  const action = columns ? (ai ? null : '見出しの列名を直すか、足りない列を追加して保存してください。')
    : details?.type === 'encoding' ? (excel ? 'Excelで開けることを確認し、Excelブック（.xlsx）で保存し直してください。'
      : 'Excelの「名前を付けて保存」で「CSV UTF-8」を選んでください。')
    : details?.type === 'data' && details.column_name ? (details.column_name === '日付'
      ? '日付を「2025/04/01」や「R7.4.1」の形式に直してください。'
      : '金額は円単位の整数で入力してください。')
    : details?.suggestion;
  const facts = details ? [
    ['入力形式', columns ? null : details.expected_value],
    ['読み取った値', columns ? null : details.actual_value],
    ['値の例', details.sample_values?.join('、')],
    ['試した文字コード', details.tried_encodings?.join('、')],
    ['補足', !columns && details.type === 'data' && action !== details.suggestion ? details.suggestion : null],
  ].filter(([, value]) => !!value) : [];

  return (
    <div ref={panel} tabIndex={-1} role="alert" className="mt-3 scroll-mt-20 space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-950 [overflow-wrap:anywhere]">
      <div className="flex items-start gap-2 font-semibold">
        <AlertCircle size={18} className="mt-0.5 shrink-0 text-red-700" aria-hidden="true" />
        <span>{details && file && <span className="mb-1 block text-xs text-red-800">
          {ai ? 'AIの分類結果' : `${files.length > 1 ? (index + 1) + '件目　' : ''}${file.name}`}
          {details.line_number != null && `　${details.line_number}行目`}
          {details.column_name && `　${details.column_name}`}
        </span>}{heading}</span>
      </div>
      {action && <p className="whitespace-pre-line">{action}</p>}
      {columns && (ai ? <HeaderFixHelp {...columns} />
        : <p><span className="font-medium">いまの見出し：</span>{columns.found.join('、')}</p>)}
      {facts.length > 0 && <details>
        <summary className="cursor-pointer py-1 text-red-900">読み取りの詳細</summary>
        <dl className="space-y-1 rounded bg-white p-2 text-slate-700">
          {facts.map(([label, value]) => <div key={label} className="grid gap-1 sm:grid-cols-[10rem_1fr]">
            <dt className="font-medium">{label}</dt><dd className="whitespace-pre-line">{value}</dd>
          </div>)}
        </dl>
      </details>}
      {details && <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {file && onReplace && <ReplaceFile accept={accept} onReplace={(next) => onReplace(files.map((old, i) => i === index ? next : old))} />}
        {ai && <button type="button" className="btn btn-secondary btn-sm" onClick={() => document.getElementById('classificationResponse')?.focus()}>回答を修正する</button>}
        {details.type === 'format' && !ai && <button type="button" className="py-2 font-medium text-blue-800 underline" onClick={onShowGuide}>取込できる形式を見る</button>}
      </div>}
    </div>
  );
}
