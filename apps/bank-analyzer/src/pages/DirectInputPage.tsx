// 直接入力（Django: direct-input）。CSV を使わず、1つの口座の取引を手で打ち込む。
// 入力欄は直接入力専用。取込ウィザードと同じ行検証・重複確認・登録処理を使う。
//
// Django 版との違い（直したもの）:
// - 口座番号を必須にする（Django 版は銀行名だけ必須で、口座番号が空だと「不明」の口座へ
//   まとめて入り、残高の突き合わせも資金移動の判定も別の口座と混ざった）
// - 金額は「1,000」のようなカンマ入りも読み、読めない値は行番号つきで止める
//   （Django 版は type=number の欄で、読めない値は黙って 0 円になった）
// - 日付だけの行は登録しない（Django 版は 0 円の取引として登録していた）。日付が空で
//   他が埋まっている行は止める（Django 版は黙って捨てていた）
// - 残高を入れれば、その場で計算上の残高と突き合わせる
// - 取込済みの取引との重複を確かめられる（Django 版の直接入力は重複を見ずに全部入れた）
// - 既存の口座を選んでも4項目は直せる（Django 版は読み取り専用になり、「新規入力」に
//   戻すと4項目とも消えた）

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, Search, Upload } from 'lucide-react';
import { useGuardedNavigate, useUnsavedGuard } from '../components/UnsavedGuard';
import { useNotice } from '../components/Notice';
import { useApiData } from '../hooks/useApiData';
import { api, errorMessage } from '../lib/api';
import { num } from '../lib/format';
import type { CaseDetail } from '../types';
import { RefDateBadge, WarekiHint } from './analysis/txParts';
import { AccountForm, AccountTypeOptions } from './import/AccountForm';
import { saveLastImport, type LastImport } from './import/lastImport';
import { ConfirmDialog } from '../components/Dialog';
import { Menu } from '../components/Menu';
import { useWizardFiles, type DuplicateCheck } from './import/useWizardFiles';
import { blankRow, checkRows, duplicateWarning, EMPTY_ACCOUNT, newKey, NO_FILE_REVIEW, sumAmounts, toCommitFile, toDuplicateCheckFile, type EditFile } from './import/wizardRows';

const INITIAL_ROWS = 3;
const FIELDS = [
  ['date', '日付'],
  ['description', '摘要'],
  ['amountOut', '出金'],
  ['amountIn', '入金'],
  ['balance', '残高'],
] as const;
// 1行に並べるか折り返すかは、画面ではなく表の枠の幅で決める（左のメニューの分だけ狭い）。
// 日付の列は「前・当・後」の印（基準日があるとき）・入力欄・和暦が入る幅
const columnsOf = (referenceDate: boolean) =>
  `grid grid-cols-2 items-center gap-1.5 ${referenceDate
    ? '@min-[43rem]:grid-cols-[1.5rem_14rem_minmax(7rem,2fr)_repeat(3,minmax(5.25rem,1fr))_2.5rem]'
    : '@min-[43rem]:grid-cols-[1.5rem_12.5rem_minmax(7rem,2fr)_repeat(3,minmax(5.25rem,1fr))_2.5rem]'}`;
const cellId = (row: number, column: number) => `direct-cell-${row}-${column}`;
const ADD_ROWS = 5;

const emptySheet = (): EditFile => ({
  key: newKey(),
  filename: '入力する取引',
  isSplit: false,
  detected: false,
  hasBalance: true,
  hasMemo: false,
  hasFlag: false,
  account: { ...EMPTY_ACCOUNT },
  rows: Array.from({ length: INITIAL_ROWS }, () => blankRow()),
  ...NO_FILE_REVIEW,
});

export function DirectInputPage() {
  const { caseId } = useParams();
  const navigate = useNavigate();
  const notice = useNotice();
  const { data, error: loadError } = useApiData(`case-${caseId}`, () => api.get<{ case: CaseDetail }>(`/cases/${caseId}`));
  const caseData = data?.case;
  const referenceDate = caseData?.referenceDate ?? null;
  const columns = columnsOf(referenceDate !== null);

  const sheet = useWizardFiles();
  useEffect(() => sheet.setFiles([emptySheet()]), [sheet.setFiles]);
  const file = sheet.files[0];

  // 口座が1つだけの案件では、その口座を最初から選んでおく（何か入れたあとは触らない）
  const only = caseData?.accounts.length === 1 ? caseData.accounts[0] : undefined;
  const preselected = useRef(false);
  useEffect(() => {
    if (!file || !only || preselected.current) return;
    preselected.current = true;
    if (Object.values(file.account).every((v) => v === '')) sheet.setAccount(file.key, only);
  }, [file, only, sheet.setAccount]);

  const [showRequired, setShowRequired] = useState(false);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [busy, setBusy] = useState<'check' | 'commit' | null>(null);
  const [checkedOnce, setCheckedOnce] = useState(false);
  const [deleteKey, setDeleteKey] = useState<number | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const rows = useMemo(() => (file ? checkRows(file.rows, true) : []), [file]);
  const filled = rows.filter((r) => !r.blank);
  const total = (key: 'amountOut' | 'amountIn') => sumAmounts(filled.map((r) => r[key]));
  const inputErrors = filled.filter((r) => r.error).length;
  const duplicates = checkedOnce ? filled.filter((r) => r.dup).length : 0;
  const warning = checkedOnce ? duplicateWarning(rows) : null;
  const balanceErrors = filled.filter((r) => r.isBalanceError).length;
  const dirty = filled.length > 0 || rows.some((r) => r.date);
  const deleteIndex = rows.findIndex((r) => r.key === deleteKey);
  const changed = () => {
    setCheckedOnce(false);
    setSubmitError(null);
  };

  const focusCell = (row: number, column = 0) => {
    requestAnimationFrame(() => document.getElementById(cellId(row, column))?.focus());
  };

  const append = (count: number) => {
    if (!file) return;
    sheet.appendRows(file.key, count);
    focusCell(rows.length);
  };
  const missingAccount = !file || file.account.accountNumber.trim() === '';
  const toImport = filled.length - (skipDuplicates ? duplicates : 0);

  // 打ちかけのまま移らない・閉じない
  useUnsavedGuard(dirty);
  const go = useGuardedNavigate();

  const blockers = [
    showRequired && missingAccount && '口座番号を入力してください。',
    inputErrors > 0 && `入力エラーの行が${inputErrors}行あります。直すか削除してください。`,
  ].filter((m): m is string => typeof m === 'string');

  const ready = () => {
    setSubmitError(null);
    if (missingAccount) {
      setShowRequired(true);
      document.getElementById('direct-accountNumber')?.focus();
      return false;
    }
    if (filled.length === 0) {
      setSubmitError('登録するデータがありません。');
      return false;
    }
    return inputErrors === 0;
  };

  const checkDuplicates = async () => {
    if (!file || !ready()) return;
    setBusy('check');
    try {
      const res = await api.post<{ files: DuplicateCheck[] }>(`/cases/${caseId}/import/check`, { files: [toDuplicateCheckFile(file)] });
      sheet.applyDuplicateCheck(res.files);
      setCheckedOnce(true);
    } catch (e) {
      setSubmitError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const commit = async () => {
    if (!file || !ready()) return;
    setBusy('commit');
    try {
      const res = await api.post<Omit<LastImport, 'at'>>(`/cases/${caseId}/import/commit`, { files: [toCommitFile(file)], skipDuplicates });
      sheet.setFiles([]);
      notice.success(res.message);
      saveLastImport(caseId!, { summary: res.summary, message: res.message, at: new Date().toISOString() });
      navigate(`/cases/${caseId}/import/result`);
    } catch (e) {
      setSubmitError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="max-w-7xl">
      <h1 className="mb-3 text-xl font-bold">取引の直接入力</h1>
      {loadError && <p className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-800">{loadError}</p>}
      <AccountTypeOptions />

      {file && (
        <fieldset disabled={busy !== null} className="min-w-0 space-y-4">
          <section className="card p-4" aria-label="口座">
            <h2 className="mb-3 font-semibold">登録先の口座</h2>
            <AccountForm
              idPrefix="direct"
              account={file.account}
              existing={caseData?.accounts ?? []}
              onChange={(patch) => { changed(); sheet.setAccount(file.key, patch); }}
              showRequired={showRequired}
            />
          </section>

          <section className="card @container" aria-labelledby="direct-title">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 p-3">
              <h2 id="direct-title" className="font-semibold">取引明細</h2>
              <span className="text-sm text-slate-600">空行と日付だけの行は登録されません。</span>
              <span className="ml-auto hidden text-xs text-slate-500 @min-[43rem]:inline">Enterで次の欄へ ・ Shift＋Enterで戻る</span>
            </div>
            <div aria-hidden="true" className={`${columns} @max-[43rem]:hidden bg-slate-50 px-3 py-2 text-sm font-medium text-slate-600 @min-[43rem]:grid`}>
              <span>行</span>
              {FIELDS.map(([key, label]) => <span key={key} className={key === 'date' && referenceDate ? 'pl-7' : undefined}>{label}</span>)}
            </div>
            <ol className="divide-y divide-slate-200">
              {rows.map((row, index) => {
                const line = index + 1;
                const duplicate = checkedOnce && row.dup;
                return (
                  <li key={row.key} className={`px-3 py-3 @min-[43rem]:py-1.5 ${row.error ? 'bg-red-50' : row.isBalanceError ? 'bg-amber-50' : 'focus-within:bg-blue-50/50'}`}>
                    <div className={columns}>
                      <span className="text-sm font-medium text-slate-600">{line}<span className="@min-[43rem]:hidden">行目</span></span>
                      {FIELDS.map(([key, label], column) => {
                        const money = column >= 2;
                        return (
                          <label key={key} className={`min-w-0 ${key === 'date' ? `grid items-center gap-x-1 @max-[43rem]:col-span-2 ${referenceDate ? 'grid-cols-[1.5rem_minmax(0,1fr)_4rem]' : 'grid-cols-[minmax(0,1fr)_4rem]'}` : key === 'description' || key === 'balance' ? '@max-[43rem]:col-span-2' : ''}`}>
                            <span className="col-span-full mb-1 block text-xs text-slate-600 @min-[43rem]:sr-only">{label}</span>
                            {key === 'date' && referenceDate && (
                              <span><RefDateBadge date={row.date} referenceDate={referenceDate} /></span>
                            )}
                            <input
                              id={cellId(index, column)}
                              aria-label={`${line}行目の${label}`}
                              aria-describedby={row.error || row.isBalanceError || duplicate ? `row-note-${row.key}` : undefined}
                              className={`input min-w-0 scroll-mt-28 ${money ? 'text-right tabular-nums' : ''}`}
                              type={key === 'date' ? 'date' : 'text'}
                              inputMode={money ? 'numeric' : undefined}
                              placeholder={money ? '円' : undefined}
                              value={row[key]}
                              onChange={(e) => {
                                changed();
                                sheet.updateRow(file.key, row.key, { [key]: e.target.value });
                              }}
                              onKeyDown={(e) => {
                                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                                e.preventDefault();
                                const next = index * FIELDS.length + column + (e.shiftKey ? -1 : 1);
                                if (next === rows.length * FIELDS.length) append(1);
                                else if (next >= 0) focusCell(Math.floor(next / FIELDS.length), next % FIELDS.length);
                              }}
                            />
                            {key === 'date' && <WarekiHint date={row.date} />}
                          </label>
                        );
                      })}
                      <div className="justify-self-end @max-[43rem]:col-start-2 @max-[43rem]:row-start-1">
                        <Menu label={`${line}行目の操作`}>
                          {(close) => (
                            <>
                              <button type="button" className="menu-item" onClick={() => {
                                close();
                                sheet.insertBelow(file.key, row.key);
                                focusCell(index + 1, row.date ? 1 : 0);
                              }}>下に1行追加{row.date && '（同じ日付）'}</button>
                              {([-1, 1] as const).map((delta) => (
                                <button type="button" key={delta} className="menu-item disabled:text-slate-400" disabled={!rows[index + delta]}
                                  onClick={() => { close(); changed(); sheet.move(file.key, row.key, delta); }}>
                                  {delta < 0 ? '上へ移動' : '下へ移動'}
                                </button>
                              ))}
                              <button type="button" className="menu-item text-red-700" onClick={() => {
                                close();
                                setDeleteKey(row.key);
                              }}>この行を削除</button>
                            </>
                          )}
                        </Menu>
                      </div>
                    </div>
                    {(row.error || row.isBalanceError || duplicate) && (
                      <div id={`row-note-${row.key}`} className="mt-1 flex flex-wrap gap-2 text-sm @min-[43rem]:ml-10">
                        {row.error && <span className="text-red-800">{row.error}</span>}
                        {row.isBalanceError && <span className="text-amber-800">残高が一致しません（計算上 {num(row.calcBalance)}円）</span>}
                        {duplicate && <span className="text-blue-800">{skipDuplicates ? '重複のため除外予定' : '重複あり・登録予定'}</span>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 p-3">
              {[1, ADD_ROWS].map((count) => (
                <button key={count} type="button" className="btn btn-secondary btn-sm" onClick={() => append(count)}>
                  <Plus size={14} />{count}行追加
                </button>
              ))}
              <p className="ml-auto flex flex-wrap justify-end gap-x-4 text-sm text-slate-600 tabular-nums">
                <span>入力済み {num(filled.length)}件</span>
                <span>出金合計 <strong className="text-red-700">{num(total('amountOut'))}円</strong></span>
                <span>入金合計 <strong className="text-blue-700">{num(total('amountIn'))}円</strong></span>
              </p>
            </div>
          </section>

          <section className="card space-y-2 p-3" aria-label="登録前の確認">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} />
                登録済みの取引と重複する行を除く
              </label>
              <button type="button" className="btn btn-secondary btn-sm" onClick={checkDuplicates} disabled={!filled.length || inputErrors > 0}>
                <Search size={14} />{busy === 'check' ? '確認中…' : '重複を確認'}
              </button>
              <span role="status" className="text-sm text-slate-600">
                {checkedOnce ? `重複 ${num(duplicates)}件` : '登録時にも重複を確認します'}
              </span>
            </div>
            {warning && <p className="text-sm text-amber-800">{warning}</p>}
            {balanceErrors > 0 && <p className="text-sm text-amber-800">残高の合わない行が{num(balanceErrors)}件あります。金額をご確認ください。</p>}
            {blockers.map((m) => <p key={m} className="text-sm text-red-700">{m}</p>)}
            {submitError && <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{submitError}</p>}
          </section>

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => go(`/cases/${caseId}`)}>
              キャンセル
            </button>
            <button type="button" className="btn btn-primary" onClick={commit} disabled={inputErrors > 0 || toImport === 0}>
              <Upload size={16} />
              {busy === 'commit' ? '登録中…' : toImport === 0 ? '登録する' : `${num(toImport)}件を登録する`}
            </button>
          </div>
          <ConfirmDialog open={deleteIndex >= 0} title="入力行の削除" danger confirmLabel="削除する"
            onClose={() => setDeleteKey(null)} onConfirm={() => {
              if (deleteKey === null) return;
              changed();
              sheet.deleteRows(file.key, new Set([deleteKey]));
              if (rows.length === 1) sheet.appendRows(file.key, 1);
              setDeleteKey(null);
            }}>
            {deleteIndex + 1}行目の入力内容を削除しますか？
          </ConfirmDialog>
        </fieldset>
      )}
    </div>
  );
}
