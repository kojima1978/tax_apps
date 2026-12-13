import { useRef, useState } from 'react';
import { ChevronDown, ClipboardCopy } from 'lucide-react';
import { IMPORT_COLUMNS, type ImportColumn } from '../../../server/lib/import/columns';
import { IMPORT_RULES, TEMPLATE_ROWS } from '../../../server/lib/import/format';

const required = IMPORT_COLUMNS.filter((c) => c.required);
const optional = IMPORT_COLUMNS.filter((c) => !c.required);
const headers = required.map((c) => c.name).join('\t');

function Columns({ columns }: { columns: ImportColumn[] }) {
  return <dl className="divide-y divide-slate-100">
    {columns.map((c) => (
      <div key={c.key} className="grid gap-1 py-2 sm:grid-cols-[10rem_1fr]">
        <dt className="font-medium">{c.name}
          {c.aliases.length > 0 && <span className="ml-2 text-xs font-normal text-slate-600 sm:ml-0 sm:block">「{c.aliases.join('」「')}」も可</span>}
        </dt>
        <dd className="text-slate-700">{c.format}</dd>
      </div>
    ))}
  </dl>;
}

type Props = { open: boolean; onToggle: (open: boolean) => void; missing?: string[] };

export function FileFormatGuide({ open, onToggle, missing = [] }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [copy, setCopy] = useState<'done' | 'manual' | null>(null);
  const copyHeaders = async () => {
    try {
      await navigator.clipboard.writeText(headers);
      setCopy('done');
    } catch {
      setCopy('manual');
    }
  };
  const close = () => {
    onToggle(false);
    setCopy(null);
    trigger.current?.focus();
  };

  return <>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls="file-format"
      className="flex items-center gap-1 py-2 text-sm font-medium text-blue-800 hover:underline"
      onClick={() => open ? close() : onToggle(true)}>
      取込できるファイル形式・列を確認
      <ChevronDown size={16} aria-hidden="true" className={open ? 'rotate-180' : ''} />
    </button>
    <section id="file-format" className="w-full min-w-0 border-t border-slate-200 pt-3 text-sm" hidden={!open} aria-label="取込できるファイル形式と列">
      {open && <>
        <p className="text-slate-700">CSV・TXT（UTF-8／Shift_JIS）と Excel（.xlsx）に対応しています。TXTはCSV形式で保存してください。</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">必須の{required.length}列と記入例</h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={copyHeaders}>
            <ClipboardCopy size={15} aria-hidden="true" />Excel用に見出しをコピー
          </button>
        </div>
        {copy === 'done' && <p role="status" className="mt-2 text-emerald-800">見出しをコピーしました。Excelの先頭セルに貼り付けてください。</p>}
        {copy === 'manual' && <label className="mt-2 block text-slate-700">自動コピーできませんでした。下の見出しを選択してコピーしてください。
          <textarea readOnly rows={2} className="input mt-1" value={headers} onFocus={(e) => e.target.select()} />
        </label>}
        <p className="my-2 text-slate-600">1行目に見出しを入れ、取引ごとに1行ずつ記入します。列の順番は自由です。</p>
        <div className="overflow-hidden rounded-md border border-slate-200">
          <table className="w-full table-fixed text-left text-xs tabular-nums sm:text-sm" aria-label="必須列の記入例">
            <thead className="bg-blue-50 text-blue-950"><tr>
              {required.map((c) => (
                <th key={c.key} scope="col" className={`px-1 py-2 sm:px-3 ${c.key === 'date' ? 'w-[30%]' : c.key === 'description' ? 'w-[26%]' : 'text-right'} ${missing.includes(c.name) ? 'bg-red-50 text-red-800' : ''}`}>
                  {c.name}{missing.includes(c.name) && <span className="block text-xs">列不足</span>}
                </th>
              ))}
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {TEMPLATE_ROWS.slice(0, 2).map((row, i) => <tr key={i}>
                {required.map((c) => <td key={c.key} className={`px-1 py-2 sm:px-3 ${c.key === 'amount_out' || c.key === 'amount_in' ? 'text-right' : ''}`}>{row[c.name]}</td>)}
              </tr>)}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-slate-600">入金・出金のどちらかが空欄でも、金額の列は両方必要です。</p>
        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-amber-950">複数口座を1ファイルにまとめる場合は、全行に銀行名と口座番号も記入してください。</p>
        <div className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
          <details>
            <summary className="cursor-pointer py-3 font-medium text-blue-800">必須列の書き方・使える別名</summary>
            <Columns columns={required} />
          </details>
          <details>
            <summary className="cursor-pointer py-3 font-medium text-blue-800">任意の{optional.length}列（口座情報・残高・分類など）</summary>
            <Columns columns={optional} />
          </details>
          <details>
            <summary className="cursor-pointer py-3 font-medium text-blue-800">詳しい取込ルール（元号・繰越・エラーなど）</summary>
            <ul className="list-disc space-y-2 pb-3 pl-5 text-slate-700">
              {IMPORT_RULES.map((rule) => <li key={rule}>{rule}</li>)}
            </ul>
          </details>
        </div>
        <button type="button" className="mt-2 py-2 text-blue-800 underline" onClick={close}>説明を閉じる</button>
      </>}
    </section>
  </>;
}
