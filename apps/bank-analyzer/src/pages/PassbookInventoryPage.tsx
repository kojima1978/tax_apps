// 通帳有無一覧表（Django: views/passbook_inventory.py・passbook_inventory.html・passbook_inventory.js）。
// 口座ごとに、年ごとの通帳の有無・通帳残高・残証残高・既経過利息・備考を一覧で直す。
//
// Django 版から直したもの:
// - 保存の失敗が画面のどこにも出なかった（fetch の catch は console.error だけで、応答の
//   ok:false も見ていない）。入れた値はそのまま残るので保存できていないことに気づけない
//   → 失敗したら元の値へ戻して通知に出す
// - 「変わったかどうか」を画面を開いた時点の値と比べていたため、A→B と直したあとに B→A へ
//   戻すと保存が飛ばず、画面は A・DB は B のままずれた → 直前に保存できた値と比べる
// - 合計を画面の入力欄から数え直していたので、通帳残高が自動（欄が空）の行は 0 として扱われ、
//   どれか1つを直した瞬間に合計が減った → サーバと同じ数え方（自動の値も含める）で数える
// - 通帳残高の欄に自動の値が入っていて、手で入れた値と区別できなかった（消すと数字そのものが
//   消えたように見える）→ 欄には手で入れた値だけを出し、自動のときは薄く値と「自動」を出す
// - 並び替えがドラッグだけで、キーボードでは動かせなかった（失敗も黙って捨てていた）
//   → 上下のボタンにして、失敗したら元の並びへ戻す
// - 口座の追加・取込はページごと再読込で、結果はメッセージだけだった → その場で一覧へ反映する
// - 印刷は「用紙に合わせて縮小」を手で選ぶ前提だった（年が24年分あると表は 559mm 幅で、
//   A4横にも収まらず右が切れる）。題も印刷されなかった → A4横で、表を用紙の幅へ縮めて刷る

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Download, Plus, Printer, Search, Upload, Wallet } from 'lucide-react';
import { DownloadButton } from '../components/DownloadButton';
import { FileDrop } from '../components/FileDrop';
import { useNotice } from '../components/Notice';
import { useApiData } from '../hooks/useApiData';
import { usePrintFit } from '../hooks/usePrintFit';
import { api, errorMessage } from '../lib/api';
import { num, warekiShort } from '../lib/format';
import { foldedYears } from '../lib/passbookYears';

type BalanceMatch = '○' | '×' | '証明のみ' | '残高証明なし';

type Row = {
  id: number;
  bankName: string;
  branchName: string;
  accountType: string;
  accountNumber: string;
  years: { year: number; has: boolean }[];
  // 手で入れた値（入れていなければ null。欄に出すのはこれ）
  manualBalance: number | null;
  // 手で入れた値が無ければ自動（相続開始日以前で最後の残高）。合計と残高一致はこちら
  passbookBalance: number | null;
  autoBalance: number | null;
  certificateBalance: number | null;
  balanceMatch: BalanceMatch;
  hasAccruedInterest: boolean;
  inventoryRemarks: string;
};

type Inventory = {
  caseName: string;
  referenceDate: string | null;
  years: { year: number; wareki: string }[];
  rows: Row[];
};

// PATCH の応答（サーバが数え直した値。画面はこれで上書きする）
type Saved = Pick<Row, 'manualBalance' | 'passbookBalance' | 'autoBalance' | 'balanceMatch'>;

// @page は Tailwind で書けないのでここだけ CSS。余白 8mm なので印刷できる幅は 297 − 16 = 281mm
const PAGE_CSS = '@media print { @page { size: A4 landscape; margin: 8mm; } }';
const PRINTABLE_WIDTH_MM = 281;

const MATCH_CLASS: Record<BalanceMatch, string> = {
  '○': 'text-emerald-700',
  '×': 'font-bold text-red-700',
  証明のみ: 'text-amber-700',
  残高証明なし: 'text-slate-600',
};

export function PassbookInventoryPage() {
  const { caseId = '' } = useParams();
  const notice = useNotice();
  const { data, error, loading, reload, setData } = useApiData(`passbook-inventory-${caseId}`, () =>
    api.get<Inventory>(`/cases/${caseId}/passbook-inventory`),
  );

  const rows = data?.rows ?? [];
  const tableBox = useRef<HTMLDivElement>(null);
  usePrintFit(tableBox, PRINTABLE_WIDTH_MM);
  const years = data?.years ?? [];
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'all' | 'years' | 'balances'>('all');
  const showYears = years.length > 0 && view !== 'balances';
  const showBalances = years.length === 0 || view !== 'years';
  const [pending, setPending] = useState(0);
  const [reordering, setReordering] = useState(false);
  // 残高不一致だけの表示。押したときの口座で固定する（直して一致した途端に、入力中の口座が消えないように）
  const [mismatchIds, setMismatchIds] = useState<ReadonlySet<number> | null>(null);
  const mismatched = rows.filter((row) => row.balanceMatch === '×');
  const filtering = query.trim() !== '' || mismatchIds !== null;
  const clearFilters = () => {
    setQuery('');
    setMismatchIds(null);
  };
  const terms = query.trim().toLowerCase().split(/\s+/);
  const visible = rows.filter((row) => {
    if (mismatchIds && !mismatchIds.has(row.id)) return false;
    const text = [row.bankName, row.branchName, row.accountType, row.accountNumber].join(' ').toLowerCase();
    return terms.every((term) => text.includes(term));
  });

  // 合計はサーバと同じ数え方（自動の通帳残高も含める）。欄の文字から数え直さない
  const totals = useMemo(
    () =>
      rows.reduce(
        (a, r) => ({ passbook: a.passbook + (r.passbookBalance ?? 0), certificate: a.certificate + (r.certificateBalance ?? 0) }),
        { passbook: 0, certificate: 0 },
      ),
    [rows],
  );

  const updateRow = (id: number, update: (row: Row) => Row) =>
    setData((d) => (d ? { ...d, rows: d.rows.map((r) => (r.id === id ? update(r) : r)) } : d));

  // 同じ口座への保存は入力順に処理し、エラー時は該当欄だけを戻す。
  const queues = useRef(new Map<number, Promise<Row>>());
  const save = (row: Row, body: Record<string, unknown>, change: (current: Row) => Row) => {
    updateRow(row.id, change);
    setPending((n) => n + 1);
    const previous = queues.current.get(row.id) ?? Promise.resolve(row);
    const task = previous.then(async (confirmed) => {
      try {
        const saved = await api.patch<Saved>(`/cases/${caseId}/passbook-inventory/accounts/${row.id}`, body);
        return { ...change(confirmed), ...saved };
      } catch (e) {
        notice.error(errorMessage(e));
        return confirmed;
      }
    });
    queues.current.set(row.id, task);
    void task.then((confirmed) => {
      setPending((n) => n - 1);
      // 後続の操作がある間は、入力中の値を古い応答で上書きしない。
      if (queues.current.get(row.id) !== task) return;
      queues.current.delete(row.id);
      updateRow(row.id, () => confirmed);
    });
  };

  // 並び替え。押したボタンは行と一緒に動くので、描画後に同じボタンへ焦点を戻す
  const moveRefs = useRef(new Map<string, HTMLButtonElement>());
  const [refocus, setRefocus] = useState<string | null>(null);
  useEffect(() => {
    if (!refocus || reordering) return;
    const [id, dir] = refocus.split(':');
    const at = (d: string) => moveRefs.current.get(`${id}:${d}`);
    const same = at(dir!);
    (same && !same.disabled ? same : at(dir === 'up' ? 'down' : 'up'))?.focus();
    setRefocus(null);
  }, [refocus, reordering]);

  const move = async (index: number, dir: 'up' | 'down') => {
    setReordering(true);
    const next = [...rows];
    const [picked] = next.splice(index, 1);
    next.splice(index + (dir === 'up' ? -1 : 1), 0, picked!);
    setData((d) => (d ? { ...d, rows: next } : d));
    setRefocus(`${picked!.id}:${dir}`);
    try {
      await api.put(`/cases/${caseId}/passbook-inventory/order`, { order: next.map((r) => r.id) });
    } catch (e) {
      setData((d) => (d ? { ...d, rows: [...d.rows].sort((a, b) => rows.findIndex((r) => r.id === a.id) - rows.findIndex((r) => r.id === b.id)) } : d));
      notice.error(errorMessage(e));
    } finally {
      setReordering(false);
    }
  };

  return (
    <div className="space-y-3 print:space-y-2">
      <style>{PAGE_CSS}</style>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <h1 className="flex items-center gap-2 text-xl font-bold">
          <Wallet size={20} className="text-slate-500" aria-hidden="true" />
          通帳有無一覧表
          {data && <small className="font-normal text-slate-600">{num(rows.length)}口座</small>}
        </h1>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Link to={`/cases/${caseId}`} className="btn btn-secondary btn-sm lg:hidden">
            <ArrowLeft size={14} aria-hidden="true" />
            分析に戻る
          </Link>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!data || pending > 0 || reordering} onClick={() => window.print()}>
            <Printer size={14} aria-hidden="true" />印刷
          </button>
          <fieldset disabled={!data || pending > 0 || reordering}>
            <DownloadButton path={`/cases/${caseId}/export/xlsx/passbook-inventory`} title="この一覧を Excel で書き出します">
              <Download size={14} aria-hidden="true" />
              Excel出力
            </DownloadButton>
          </fieldset>
        </div>
      </div>

      <h1 className="hidden text-base font-bold print:block">通帳有無一覧表　{data?.caseName}</h1>

      {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {loading && !data && <p className="py-8 text-center text-slate-500">読み込み中…</p>}

      {data && (
        <>
          {!data.referenceDate && (
            <p className="flex flex-wrap items-center gap-2 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 print:hidden">
              <AlertTriangle size={16} aria-hidden="true" />
              相続開始日が未設定のため、各口座の最新残高を使用します。
              <Link to={`/cases/${caseId}`} className="text-blue-700 underline">
                案件の設定で入力
              </Link>
            </p>
          )}
          {data.referenceDate && (
            <p className="text-xs text-slate-500">
              通帳残高（自動）は相続開始日 {warekiShort(data.referenceDate)} 以前で最後の残高です。
            </p>
          )}

          <div className="space-y-3 print:hidden">
            <AddAccountCard caseId={caseId} onDone={() => { clearFilters(); reload(); }} />
            {rows.length === 0 ? (
              <div className="card px-4 py-10 text-center">
                <h2 className="font-semibold">口座がありません</h2>
                <p className="my-3 text-sm text-slate-600">取引を取り込むか、残高証明書から口座を追加できます。</p>
                <Link to={`/cases/${caseId}/import`} className="btn btn-primary btn-sm">取引を取り込む</Link>
              </div>
            ) : (
              <>
                <div className="card space-y-3 p-3 text-sm">
                  <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 tabular-nums">
                    <span className="font-semibold">全口座の合計</span>
                    <span>通帳残高 <strong>{num(totals.passbook)}円</strong></span>
                    <span>残高証明書 <strong>{num(totals.certificate)}円</strong></span>
                    {(mismatched.length > 0 || mismatchIds) && (
                      <button type="button" aria-pressed={mismatchIds !== null}
                        title={mismatchIds ? 'すべての口座の表示に戻します' : '残高が一致しない口座だけを表示します'}
                        className={`rounded border px-2 py-0.5 font-bold text-red-700 ${mismatchIds ? 'border-red-400 bg-red-50' : 'border-red-200 hover:bg-red-50'}`}
                        onClick={() => setMismatchIds(mismatchIds ? null : new Set(mismatched.map((r) => r.id)))}>
                        残高不一致 {num(mismatched.length)}口座
                      </button>
                    )}
                    <span className="text-xs text-slate-600 sm:ml-auto" role="status">{pending || reordering ? '保存中…' : '変更は自動保存されます'}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="relative min-w-0 flex-1 basis-56">
                      <Search size={16} aria-hidden="true" className="absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400" />
                      <input type="search" className="input pl-8" value={query} onChange={(e) => setQuery(e.target.value)}
                        aria-label="口座を検索" placeholder="銀行名・支店名・口座番号で検索" />
                    </label>
                    {years.length > 0 && (
                      <div className="flex rounded-md border border-slate-300" role="group" aria-label="表示項目">
                        {([['all', 'すべて'], ['years', '通帳のみ'], ['balances', '残高のみ']] as const).map(([key, label]) => (
                          <button type="button" key={key} aria-pressed={view === key} onClick={() => setView(key)}
                            className={`px-3 py-2 first:rounded-l-md last:rounded-r-md ${view === key ? 'bg-blue-700 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>
                            {label}
                          </button>
                        ))}
                      </div>
                    )}
                    {filtering && (
                      <>
                        <span role="status">{num(visible.length)}口座を表示</span>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>絞り込みを解除</button>
                      </>
                    )}
                  </div>
                </div>
                {(filtering || view !== 'all') && <p className="text-xs text-slate-600">印刷・Excel出力には全口座・全年の全項目が含まれます。</p>}
                {showYears && (
                  <p className="text-sm text-slate-600">
                    年を押すと通帳の有無を切り替えられます。<span className="font-semibold text-emerald-800">○ あり</span> ／ − なし
                  </p>
                )}
                {!visible.length && <p className="py-8 text-center text-sm text-slate-600">該当する口座はありません。</p>}
                {visible.map((row) => {
                  const i = rows.indexOf(row);
                  const name = [row.bankName, row.branchName, row.accountType, row.accountNumber].filter(Boolean).join(' ');
                  const available = row.years.filter((y) => y.has).length;
                  return (
                    <section key={row.id} className="card" aria-label={name}>
                      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
                        <span className="text-xs text-slate-500">{i + 1}</span>
                        <h2 className="min-w-0 font-semibold [overflow-wrap:anywhere]">{name}</h2>
                        {row.years.length > 0 && <span className="text-xs text-slate-600">通帳あり {available} / {row.years.length}年</span>}
                        {!filtering && rows.length > 1 && (
                          <div className="ml-auto flex gap-1">
                            {(['up', 'down'] as const).map((dir) => (
                              <button
                                key={dir}
                                type="button"
                                ref={(el) => {
                                  if (el) moveRefs.current.set(`${row.id}:${dir}`, el);
                                  else moveRefs.current.delete(`${row.id}:${dir}`);
                                }}
                                className="btn btn-secondary btn-sm px-1"
                                disabled={reordering || (dir === 'up' ? i === 0 : i === rows.length - 1)}
                                onClick={() => void move(i, dir)}
                                title={dir === 'up' ? '1つ上へ' : '1つ下へ'}
                                aria-label={`${row.bankName}${row.accountNumber} を1つ${dir === 'up' ? '上' : '下'}へ`}
                              >
                                {dir === 'up' ? <ArrowUp size={15} aria-hidden="true" /> : <ArrowDown size={15} aria-hidden="true" />}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className={`grid gap-4 p-3 ${showYears && showBalances ? 'xl:grid-cols-[minmax(0,1fr)_28rem]' : ''}`}>
                        {showYears && (
                          <YearCells name={name} cells={row.years} wareki={years.map((y) => y.wareki)}
                            onToggle={(year, has) => save(row, { field: 'passbookYear', year, value: has }, (r) => setYears(r, year, year, has))}
                            onRange={(from, to, has) => save(row, { field: 'passbookYears', from, to, value: has }, (r) => setYears(r, from, to, has))} />
                        )}
                        <div className={`min-w-0 text-sm ${!showBalances ? 'hidden' : showYears ? 'space-y-2' : 'grid items-center gap-2 xl:grid-cols-[2fr_1.25fr_1fr]'}`}>
                          <div className="grid grid-cols-2 gap-2">
                            <label className="min-w-0">通帳残高（円）
                              <AmountCell value={row.manualBalance} auto={row.autoBalance} label={`${name} の通帳残高`}
                                onSave={(v) => save(row, { field: 'passbookBalance', value: v }, (r) => ({ ...r, manualBalance: v }))} />
                            </label>
                            <label className="min-w-0">残高証明書（円）
                              <AmountCell value={row.certificateBalance} label={`${name} の残証残高`}
                                onSave={(v) => save(row, { field: 'certificateBalance', value: v }, (r) => ({ ...r, certificateBalance: v }))} />
                            </label>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className={MATCH_CLASS[row.balanceMatch]}>
                              {row.balanceMatch === '○' ? '残高一致' : row.balanceMatch === '×'
                                ? `残高差 ${num(Math.abs(row.passbookBalance! - row.certificateBalance!))}円` : row.balanceMatch}
                            </span>
                            <label className="flex items-center gap-1.5">
                              <input type="checkbox" checked={row.hasAccruedInterest} aria-label={`${name} の既経過利息`}
                                onChange={() => save(row, { field: 'hasAccruedInterest', value: !row.hasAccruedInterest },
                                  (r) => ({ ...r, hasAccruedInterest: !row.hasAccruedInterest }))} />
                              既経過利息あり
                            </label>
                          </div>
                          <RemarksCell value={row.inventoryRemarks} label={`${name} の備考`}
                            onSave={(v) => save(row, { field: 'inventoryRemarks', value: v }, (r) => ({ ...r, inventoryRemarks: v }))} />
                        </div>
                      </div>
                    </section>
                  );
                })}
              </>
            )}
          </div>
          {/* 印刷直前に用紙幅を計測できるよう、画面では高さ0の領域に置く。 */}
          <div className="invisible h-0 overflow-hidden print:visible print:h-auto print:overflow-visible" aria-hidden="true">
            <div ref={tableBox}>
              <table className="table-base">
                <thead>
                  <tr>
                    {['No', '銀行名', '支店名', '種類', '口座番号'].map((title) => <th key={title}>{title}</th>)}
                    {years.map((y) => <th key={y.year} className="text-center">{y.year}<br />{y.wareki}</th>)}
                    {['通帳残高', '残高一致', '残証残高', '既経過利息', '備考'].map((title) => <th key={title}>{title}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.id} className="break-inside-avoid">
                      <td>{i + 1}</td><td>{r.bankName}</td><td>{r.branchName}</td><td>{r.accountType}</td><td>{r.accountNumber}</td>
                      {r.years.map((y) => <td key={y.year} className="text-center">{y.has ? '○' : ''}</td>)}
                      <td className="text-right">{r.passbookBalance === null ? '' : num(r.passbookBalance)}</td>
                      <td className="text-center">{r.balanceMatch}</td>
                      <td className="text-right">{r.certificateBalance === null ? '' : num(r.certificateBalance)}</td>
                      <td className="text-center">{r.hasAccruedInterest ? '有' : ''}</td>
                      <td className="max-w-60 [overflow-wrap:anywhere]">{r.inventoryRemarks}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="text-right font-bold">
                    <td colSpan={5 + years.length}>計（{num(rows.length)}口座）</td>
                    <td>{num(totals.passbook)}</td><td /><td>{num(totals.certificate)}</td><td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 欄ごとの小物
// ---------------------------------------------------------------------------

const setYears = (row: Row, from: number, to: number, has: boolean): Row => ({
  ...row,
  years: row.years.map((y) => (y.year >= from && y.year <= to ? { ...y, has } : y)),
});

// 年ごとの通帳の有無。通帳の無い古い年は折りたたみ、続く年は範囲でまとめて切り替える
function YearCells({
  name,
  cells,
  wareki,
  onToggle,
  onRange,
}: {
  name: string;
  cells: Row['years'];
  wareki: string[];
  onToggle: (year: number, has: boolean) => void;
  onRange: (from: number, to: number, has: boolean) => void;
}) {
  // 折りたたむ年数は開いたときに決める（最初の「あり」を外した途端に、その年まで隠れないように）
  const [initial] = useState(() => foldedYears(cells.map((y) => y.has)));
  const [open, setOpen] = useState(false);
  // 隠れた年が範囲の設定で「あり」になったら、そこまで出す
  const firstHas = cells.findIndex((y) => y.has);
  const folded = firstHas < 0 ? initial : Math.min(initial, firstHas);
  const [first, last] = [cells[0]!.year, cells[cells.length - 1]!.year];
  const [from, setFrom] = useState(cells[firstHas]?.year ?? first);
  const [to, setTo] = useState(last);
  const select = (label: string, value: number, onChange: (year: number) => void) => (
    <select className="input w-auto py-1" aria-label={`${name} の${label}`} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {cells.map((y, i) => <option key={y.year} value={y.year}>{y.year}年（{wareki[i]}）</option>)}
    </select>
  );

  return (
    <div className="min-w-0 space-y-2">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(5.75rem,1fr))] content-start gap-1">
        {cells.map((y, i) => (i >= folded || open) && (
          <button type="button" key={y.year} aria-pressed={y.has} aria-label={`${name} の ${y.year}年の通帳`}
            className={`flex items-baseline justify-center gap-1 rounded border px-1 py-1 text-sm whitespace-nowrap tabular-nums hover:border-blue-600 focus-visible:ring-2 focus-visible:ring-blue-600 ${y.has ? 'border-emerald-200 bg-emerald-50 font-semibold text-emerald-900' : 'border-slate-200 bg-white text-slate-600'}`}
            onClick={() => onToggle(y.year, !y.has)}>
            {y.year}
            <span className="text-xs font-normal">{wareki[i]}</span>
            <span aria-hidden="true">{y.has ? '○' : '−'}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-1 text-sm">
        {folded > 0 && (
          <button type="button" className="py-0.5 text-blue-800 underline underline-offset-2" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? '通帳のない古い年を隠す' : `通帳のない${cells[0]!.year}〜${cells[folded - 1]!.year}年を表示（${folded}年）`}
          </button>
        )}
        {cells.length > 2 && (
          <details className="open:basis-full">
            <summary className="cursor-pointer py-0.5 text-blue-800">範囲でまとめて設定</summary>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {select('範囲の最初の年', from, setFrom)}
              <span>から</span>
              {select('範囲の最後の年', to, setTo)}
              <span>までを</span>
              {([[true, 'あり'], [false, 'なし']] as const).map(([has, label]) => (
                <button type="button" key={label} className="btn btn-secondary btn-sm" disabled={from > to} onClick={() => onRange(from, to, has)}>
                  {label}
                </button>
              ))}
              {from > to && <span role="alert" className="text-red-700">最初の年を最後の年以前にしてください</span>}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

// 金額の欄。欄から離れたときに保存する。
// value は「手で入れた値」だけ。auto があれば薄く出す（欄が空でも 0 円ではない）
function AmountCell({ value, auto, label, onSave }: { value: number | null; auto?: number | null; label: string; onSave: (v: number | null) => void }) {
  const text = value === null ? '' : num(value);
  const [draft, setDraft] = useState(text);
  const [last, setLast] = useState(text);
  if (last !== text) {
    setLast(text);
    setDraft(text);
  }
  const [invalid, setInvalid] = useState(false);

  const commit = () => {
    const raw = draft.replace(/,/g, '').trim();
    if (raw !== '' && !/^-?\d+$/.test(raw)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    const next = raw === '' ? null : Number(raw);
    // 直前に保存できた値と比べる（開いたときの値と比べると、戻したときに保存が飛ぶ）
    if (next === value) {
      setDraft(text);
      return;
    }
    onSave(next);
  };

  return (
    <>
      <input
        type="text"
        inputMode="numeric"
        className={`input py-1 text-right tabular-nums placeholder:text-slate-600 ${invalid ? 'border-red-400' : ''}`}
        value={draft}
        placeholder={auto !== null && auto !== undefined ? num(auto) : ''}
        aria-label={label}
        aria-invalid={invalid || undefined}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => {
          setDraft(e.target.value.replace(/,/g, ''));
          e.target.select();
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
          if (e.key === 'Escape') {
            setInvalid(false);
            setDraft(text);
          }
        }}
      />
      {invalid && (
        <span role="alert" className="block text-right text-xs text-red-700">
          数字で入力してください
        </span>
      )}
      {value === null && auto !== null && auto !== undefined && <span className="block text-right text-xs text-slate-600">自動</span>}
    </>
  );
}

// 備考の欄。欄から離れたとき・Enter で保存、Esc で取り消し
function RemarksCell({ value, label, onSave }: { value: string; label: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [last, setLast] = useState(value);
  if (last !== value) {
    setLast(value);
    setDraft(value);
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
    if (e.key === 'Escape') setDraft(value);
  };
  return (
    <input
      type="text"
      className="input py-1"
      placeholder="備考"
      value={draft}
      aria-label={label}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => {
        if (draft !== value) onSave(draft);
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// 残高証明書だけの口座（取引の無い口座を足す・リストを取り込む）
// ---------------------------------------------------------------------------

const ADD_FIELDS = [
  { key: 'bankName', label: '銀行名', placeholder: '例: みずほ銀行', required: false },
  { key: 'branchName', label: '支店名', placeholder: '例: 本店', required: false },
  { key: 'accountType', label: '種類', placeholder: '例: 普通', required: false },
  { key: 'accountNumber', label: '口座番号', placeholder: '必須', required: true },
  { key: 'certificateBalance', label: '残証残高', placeholder: '1000000', required: false },
  { key: 'passbookBalance', label: '通帳残高', placeholder: '空欄なら自動', required: false },
] as const;

type AddForm = Record<(typeof ADD_FIELDS)[number]['key'], string> & { hasAccruedInterest: boolean; inventoryRemarks: string };

const EMPTY: AddForm = {
  bankName: '',
  branchName: '',
  accountType: '',
  accountNumber: '',
  certificateBalance: '',
  passbookBalance: '',
  hasAccruedInterest: false,
  inventoryRemarks: '',
};

function AddAccountCard({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const notice = useNotice();
  const [open, setOpen] = useState<'add' | 'import' | null>(null);
  const [form, setForm] = useState<AddForm>(EMPTY);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);

  const addAccount = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post<{ message: string }>(`/cases/${caseId}/passbook-inventory/accounts`, { ...form });
      notice.success(res.message);
      setForm(EMPTY);
      setOpen(null);
      onDone();
    } catch (err) {
      notice.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const importList = async (e: FormEvent) => {
    e.preventDefault();
    const file = files[0];
    if (!file) {
      notice.error('取込ファイルを選択してください。');
      return;
    }
    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await api.post<{ message: string }>(`/cases/${caseId}/passbook-inventory/import`, body);
      notice.success(res.message);
      setFiles([]);
      setOpen(null);
      onDone();
    } catch (err) {
      notice.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card p-4 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium">残高証明書だけの口座</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary btn-sm" aria-expanded={open === 'add'} onClick={() => setOpen(open === 'add' ? null : 'add')}>
            <Plus size={14} aria-hidden="true" />
            1件追加
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-expanded={open === 'import'}
            onClick={() => setOpen(open === 'import' ? null : 'import')}
          >
            <Upload size={14} aria-hidden="true" />
            リストを取込
          </button>
        </div>
      </div>

      {open === 'add' && (
        <form className="mt-3 border-t border-slate-200 pt-3" onSubmit={addAccount}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ADD_FIELDS.map((f) => (
              <div key={f.key}>
                <label className="label" htmlFor={`add-${f.key}`}>
                  {f.label}
                  {f.required && <span className="ml-1 text-red-600">*</span>}
                </label>
                <input
                  id={`add-${f.key}`}
                  required={f.required}
                  className="input"
                  value={form[f.key]}
                  placeholder={f.placeholder}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
              </div>
            ))}
            <div>
              <label className="label" htmlFor="add-remarks">
                備考
              </label>
              <input
                id="add-remarks"
                className="input"
                value={form.inventoryRemarks}
                placeholder="空欄なら「取引履歴なし・残高証明書あり」"
                onChange={(e) => setForm({ ...form, inventoryRemarks: e.target.value })}
              />
            </div>
            <label className="flex items-center gap-2 self-end pb-1.5 text-sm">
              <input type="checkbox" checked={form.hasAccruedInterest} onChange={(e) => setForm({ ...form, hasAccruedInterest: e.target.checked })} />
              既経過利息あり
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <span className="mr-auto text-xs text-slate-500">同じ口座番号の口座があれば、その口座を直します。</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(null)}>
              閉じる
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              {busy ? '追加中…' : '追加'}
            </button>
          </div>
        </form>
      )}

      {open === 'import' && (
        <form className="mt-3 border-t border-slate-200 pt-3" onSubmit={importList} noValidate>
          <FileDrop
            accept=".csv,.xlsx"
            files={files}
            onChange={setFiles}
            hint="CSV / Excel（10MBまで）"
          />
          <p className="mt-2 text-xs text-slate-500">
            列名: 銀行名、支店名、種類、口座番号、残証残高、通帳残高、既経過利息、備考。口座番号が既存なら上書き更新します。
            読めない金額が1つでもあれば、1件も取り込みません。
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(null)}>
              閉じる
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || files.length === 0}>
              {busy ? '取込中…' : '取り込む'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
