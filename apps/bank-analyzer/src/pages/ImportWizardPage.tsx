// 取込ウィザード（Django: import-wizard）。1 ファイルを選ぶ → 2 口座を決める → 3 内容を直して取り込む
//
// Django 版との違い（直したもの）:
// - 手順を戻っても直した値・消した行が残る（Django 版は描き直して元に戻っていた）
// - 既存の口座は各ファイルの選択欄から選べる（Django 版のボタンは :hover の中にあって押せなかった）
// - 残高の誤差は直すたびに数え直す（「再計算」ボタンが要らない）
// - 重複は手順2で決めた口座で判定し直す（Django 版はファイルから読めた口座番号のままだった）
// - 重複の行も画面からは消さずに全部送り、除外するかはサーバが DB の最新の状態で決める
//   （Django 版は画面側で重複を落としていたので、直して重複でなくなった行まで捨てていた）
// - xlsx も選べる（サーバは読めるのに、Django 版の画面は .csv しか選ばせなかった）
// - 手順1に「取込できる形式」（列の表・ひな形・AI に渡す指示文）。列が足りないエラーは
//   足りない列とファイルにあった列を並べて、そこへ案内する（依頼24）
// - CSV の分類・メモ・要確認の列を読む。手順3で分類を行ごとに直せ、知らない分類名は読み替え先を選ぶ
// - AI の読み取り（依頼26）: .txt も CSV として読む。取引でない行（繰越など）は読み飛ばして手順3に一覧を出し、
//   繰越の残高は残高のつながりの出発点にする。読めない日付・金額や列ずれの疑いはファイルを止めず、
//   問題の行として手順3で直す（「このままでよい」か削除でもよい）

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, FileUp, Sparkles, Upload } from 'lucide-react';
import { FileDrop } from '../components/FileDrop';
import { Breadcrumb } from '../components/Layout';
import { useNotice } from '../components/Notice';
import { useApiData } from '../hooks/useApiData';
import { ApiError, api, errorMessage } from '../lib/api';
import { num } from '../lib/format';
import type { CaseDetail } from '../types';
import { missingColumnsOf } from '../../server/lib/import/errors';
import { ImportErrorBox, type ParseFailure } from './import/ImportErrorBox';
import { AccountForm, AccountTypeOptions } from './import/AccountForm';
import { FORMAT_GUIDE_ID, FormatGuide } from './import/FormatGuide';
import { saveLastImport, type LastImport } from './import/lastImport';
import { PreviewTable } from './import/PreviewTable';
import { Dialog } from '../components/Dialog';
import { EditRowDialog } from './import/EditRowDialog';
import { ImportIssueList, SaveIssueLogButton } from './import/ImportIssueList';
import { excludeSkipped, importCount, importIssues, type ImportIssue } from './import/importIssues';
import { pickCompatibleAccount } from '../../server/lib/accountIdentity';
import type { EraChoice } from '../../server/lib/import/eralessDates';
import { useWizardFiles, type DuplicateCheck } from './import/useWizardFiles';
import {
  applyEra,
  checkRows,
  matchesPreview,
  type PreviewFilter,
  isBlankRow,
  patternLearningCandidates,
  reviewCounts,
  toCommitFile,
  toDuplicateCheckFile,
  toEditFiles,
  unknownCategories,
  unreadableFlagCount,
  type EditFile,
  type ParsedPreviewFile,
} from './import/wizardRows';

const MAX_FILES = 10;
const FILE_TYPES = '.csv,.xlsx,.txt';
const ACCEPT = /\.(csv|xlsx|txt)$/i;
function fileIssue(file: File) {
  if (/\.xls$/i.test(file.name)) return 'Excelで「Excel ブック（.xlsx）」に保存し直してください。';
  if (/\.pdf$/i.test(file.name)) return '通帳PDFは上の「PDFをAIで処理」から読み取れます。';
  if (!ACCEPT.test(file.name)) return '対象外の形式です。CSV・XLSX・TXTを選んでください。';
  if (!file.size) return '空のファイルです。データの入ったファイルを選んでください。';
  if (file.size > 10 * 1024 * 1024) return '10MBを超えています。ファイルを分割してください。';
  return null;
}
const STEPS = ['ファイル選択', '口座の確認', '内容の確認'] as const;
type Step = 1 | 2 | 3;

function Stepper({ step }: { step: Step }) {
  return (
    <ol className="mb-4 grid grid-cols-3 gap-1 text-xs sm:gap-2 sm:text-sm">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const state = n < step ? 'done' : n === step ? 'current' : 'todo';
        return (
          <li
            key={label}
            aria-current={state === 'current' ? 'step' : undefined}
            className={`flex items-center justify-center gap-1 rounded-md px-1 py-2 ${
              state === 'current' ? 'bg-blue-600 font-semibold text-white' : state === 'done' ? 'bg-blue-100 text-blue-900' : 'bg-slate-100 text-slate-500'
            }`}
          >
            {state === 'done' ? <Check size={14} /> : <span>{n}</span>}
            {label}
          </li>
        );
      })}
    </ol>
  );
}

type AccountPeriod = { bankName: string; branchName: string; accountNumber: string; from: string; to: string };

// 端末の今日（'YYYY-MM-DD'。toISOString は UTC なので朝9時前に前の日になる）
const localIsoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const sameFiles = (a: File[], b: File[] | null) => b !== null && a.length === b.length && a.every((f, i) => f === b[i]);

export function ImportWizardPage() {
  const { caseId } = useParams();
  const navigate = useNavigate();
  const notice = useNotice();
  const { data, error: loadError } = useApiData(`case-${caseId}`, () => api.get<{ case: CaseDetail }>(`/cases/${caseId}`));
  const caseData = data?.case;

  const [step, setStep] = useState<Step>(1);
  const [uploads, setUploads] = useState<File[]>([]);
  const [aiStage, setAiStage] = useState<'ocr' | 'classification'>('ocr');
  const [aiCsv, setAiCsv] = useState('');
  const aiFiles = useMemo(() => aiCsv
    ? [new File([`\ufeff${aiCsv}\r\n`], 'AI分類済み.csv', { type: 'text/csv;charset=utf-8' })]
    : [], [aiCsv]);
  const changeStage = (stage: typeof aiStage) => {
    setAiStage(stage);
    setParseError(null);
    requestAnimationFrame(() => document.getElementById(FORMAT_GUIDE_ID)?.focus());
  };
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);
  // いまの手順2・3の中身を作ったファイル。選び直していなければ読み直さない（直した値を残すため）
  const [parsedFrom, setParsedFrom] = useState<File[] | null>(null);
  const [parseError, setParseError] = useState<ParseFailure | null>(null);
  const changeUploads = (files: File[]) => {
    setUploads(files);
    setParseError(null);
  };
  const [busy, setBusy] = useState(false);
  const [showRequired, setShowRequired] = useState(false);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [filter, setFilter] = useState<PreviewFilter>('all');
  const [checkFailed, setCheckFailed] = useState(false);
  const filterBar = useRef<HTMLDivElement>(null);
  const confirmArea = useRef<HTMLDivElement>(null);
  const [allowNoBalance, setAllowNoBalance] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  // 確定前の確認（知らせる行があるときだけ開く）
  const [confirming, setConfirming] = useState(false);
  // 取込設定の一覧から開いた行の編集
  const [issueEditing, setIssueEditing] = useState<{ fileKey: number; rowKey: number } | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [method, setMethod] = useState<'ai' | 'file'>(() => (window.location.hash === `#${FORMAT_GUIDE_ID}` ? 'ai' : 'file'));
  // 選べる分類（parse がいまの設定から返す。未分類は除く）
  const [categories, setCategories] = useState<string[]>([]);
  // 口座ごとの取込済みの取引の期間（元号の無い日付の候補の目印）
  const [accountPeriods, setAccountPeriods] = useState<AccountPeriod[]>([]);
  const picked = method === 'file' ? uploads : aiStage === 'classification' ? aiFiles : [];
  const fileError = picked.length > MAX_FILES ? `${MAX_FILES}ファイルまで選べます。あと${picked.length - MAX_FILES}件外してください。`
    : method === 'ai' && picked[0] ? fileIssue(picked[0]) : null;
  const invalidFiles = !!fileError || picked.some(fileIssue);
  const repeated = uploads.filter((f, i) => uploads.findIndex((other) =>
    other.name === f.name && other.size === f.size && other.lastModified === f.lastModified) !== i);
  const wizard = useWizardFiles();
  const [lastChange, setLastChange] = useState<{
    fileKey: number;
    keys: Set<number>;
    excluded: boolean;
    message: string;
  } | null>(null);
  const unknowns = useMemo(() => unknownCategories(wizard.files), [wizard.files]);
  const unreadableFlags = useMemo(() => unreadableFlagCount(wizard.files), [wizard.files]);
  const learningCandidates = useMemo(() => patternLearningCandidates(wizard.files, skipDuplicates), [wizard.files, skipDuplicates]);

  const showGuide = () => {
    if (method === 'ai') setParseError(null);
    setMethod('file');
    setGuideOpen(true);
    requestAnimationFrame(() => {
      const guide = document.getElementById(FORMAT_GUIDE_ID);
      guide?.focus({ preventScroll: true });
      guide?.scrollIntoView({ block: 'start' });
    });
  };

  const checked = useMemo(() => new Map(wizard.files.map((f) => [f.key, checkRows(f.rows, f.hasBalance, f.openingBalance)])), [wizard.files]);
  const summary = useMemo(() => {
    const visible = [...checked.values()].flat().filter((r) => !r.blank);
    const all = visible.filter((r) => !r.excluded);
    const duplicates = all.filter((r) => r.dup).length;
    return {
      rows: all.length,
      excluded: visible.length - all.length,
      duplicates,
      balanceErrors: all.filter((r) => r.isBalanceError).length,
      inputErrors: all.filter((r) => r.error).length,
      // 重複として除く行は取り込まないので、要確認でも確定を止めない（入力の誤りはサーバが全行を読むので止める）
      openIssues: all.filter((r) => !r.error && matchesPreview(r, 'review', skipDuplicates)).length,
      toImport: all.length - (skipDuplicates ? duplicates : 0),
    };
  }, [checked, skipDuplicates]);
  const filters = [
    ['all', 'すべて', summary.rows + summary.excluded],
    ['review', '要確認', summary.inputErrors + summary.openIssues],
    ['balance', '残高差', summary.balanceErrors],
    ['duplicate', '重複', summary.duplicates],
    ['excluded', '対象外', summary.excluded],
  ] as const;
  const filterHints: Record<PreviewFilter, string> = {
    all: summary.inputErrors + summary.openIssues > 0
      ? 'まず「要確認」を開き、取込前に対応が必要な行を確認してください。'
      : '取り込まない行は「対象外」を選びます。「元に戻す」で取り消せます。',
    review: '「編集」で内容を確認し、入力エラーを修正してください。取り込まない行は「対象外」にします。',
    balance: '記載の残高と入出金から計算した残高が一致しません。残高差だけなら修正せずに取り込めます。',
    duplicate: skipDuplicates ? '登録済みの取引と重なるため、自動で除外します。扱いは「取込設定」で変更できます。'
      : '登録済みの取引も取り込む設定です。二重計上を避けるには「取込設定」で「重複を除く」を選びます。',
    excluded: '「元に戻す」で対象外を解除できます。重複の扱いは取込設定に従います。',
  };
  const activeCount = filters.find(([key]) => key === filter)![2];
  const noBalanceFiles = wizard.files.filter((f) => !f.hasBalance && f.rows.some((r) => !r.excluded && !isBlankRow(r)));
  const skippedFiles = wizard.files.filter((f) => f.skipped.length > 0);
  const skippedTotal = skippedFiles.reduce((n, f) => n + f.skipped.length, 0);
  const missingAccounts = wizard.files.filter((f) => !f.account.accountNumber.trim());
  const focusMissing = () => {
    const index = wizard.files.indexOf(missingAccounts[0]!);
    document.getElementById(`acc-${index}-accountNumber`)?.focus();
  };

  const parse = async () => {
    setParseError(null);
    if (picked.length === 0) return setParseError({ message: 'ファイルを選択してください。', details: null });
    if (invalidFiles || busy) return;
    if (sameFiles(picked, parsedFrom)) return setStep(2);

    const form = new FormData();
    picked.forEach((f, i) => form.append(`file_${i}`, f));
    setBusy(true);
    try {
      const res = await api.post<{ files: ParsedPreviewFile[]; categories: string[]; accountPeriods: AccountPeriod[] }>(
        `/cases/${caseId}/import/parse`,
        form,
      );
      wizard.setFiles(toEditFiles(res.files).map(file => ({ ...file, aiClassified: method === 'ai' })));
      setCategories(res.categories);
      setAccountPeriods(res.accountPeriods);
      setParsedFrom(picked);
      setShowRequired(false);
      setAllowNoBalance(false);
      setStep(2);
    } catch (e) {
      setParseError({ message: errorMessage(e), details: e instanceof ApiError ? (e.details as ParseFailure['details']) : null });
    } finally {
      setBusy(false);
    }
  };

  // 重複は手順2で決めた口座で判定し直してから見せる（プレビューはファイルから読めた口座番号で
  // 判定しているので、口座を選んだファイルは「重複 0件」のままになる）。
  // 判定し直せなくても先へは進める（確定時にサーバがもう一度判定する）
  const checkDuplicates = async (files: typeof wizard.files) => {
    try {
      const res = await api.post<{ files: DuplicateCheck[] }>(`/cases/${caseId}/import/check`, { files: files.map(toDuplicateCheckFile) });
      wizard.applyDuplicateCheck(res.files);
      setCheckFailed(false);
    } catch {
      // 口座変更前の判定をそのまま表示しない。
      setCheckFailed(true);
      wizard.setFiles((list) => list.map((f) => ({ ...f, rows: f.rows.map((r) => ({ ...r, dup: null })) })));
    }
  };

  const toPreview = async () => {
    if (missingAccounts.length) {
      setShowRequired(true);
      focusMissing();
      return;
    }
    setCommitError(null);
    setBusy(true);
    try {
      await checkDuplicates(wizard.files);
    } finally {
      setBusy(false);
    }
    setLastChange(null);
    setFilter('all');
    setStep(3);
  };

  // 元号の無い日付に元号を当てる（依頼27）。日付が入ったので重複も判定し直す
  const applyEraTo = (fileKey: number, rowKeys: ReadonlySet<number>, era: EraChoice) => {
    const next = applyEra(wizard.files, fileKey, rowKeys, era);
    wizard.setFiles(next);
    void checkDuplicates(next);
  };
  const today = localIsoDate(new Date());

  const needsBalanceConsent = noBalanceFiles.length > 0 && !allowNoBalance;
  const returnFilter = summary.inputErrors + summary.openIssues > 0 ? 'review'
    : !summary.rows && summary.excluded ? 'excluded'
    : summary.duplicates && !summary.toImport ? 'duplicate' : 'all';
  // 入力エラー・要確認の行は、確定前の確認で「除いて取り込む」を選べば対象外にして進める
  const issues = useMemo(() => importIssues(wizard.files, checked, skipDuplicates), [wizard.files, checked, skipDuplicates]);
  const skipIssues = issues.filter((i) => i.level === 'skip').length;
  const warnIssues = issues.length - skipIssues;
  const commitFiles = useMemo(() => excludeSkipped(wizard.files, issues), [wizard.files, issues]);
  const toImportAfter = skipIssues ? importCount(commitFiles, skipDuplicates) : summary.toImport;
  const commitBlockers = [
    summary.rows === 0 && '取り込む行がありません。明細の「対象外」を確認してください。',
    summary.rows > 0 && !summary.toImport && 'すべての取引が重複のため除外されます。',
    summary.toImport > 0 && !toImportAfter && '取り込めない行を除くと、取り込む行がありません。行を直してください。',
  ].filter((m): m is string => typeof m === 'string');
  const caseName = caseData?.name ?? '案件';
  const editingFile = issueEditing && wizard.files.find((f) => f.key === issueEditing.fileKey);
  const editingIndex = editingFile ? editingFile.rows.findIndex((r) => r.key === issueEditing!.rowKey) : -1;

  const requestCommit = () => {
    if (needsBalanceConsent || commitBlockers.length) return;
    if (issues.length) setConfirming(true);
    else void commit(wizard.files, []);
  };

  const commit = async (files: EditFile[], logged: ImportIssue[]) => {
    if (needsBalanceConsent || commitBlockers.length) return;
    setConfirming(false);
    setBusy(true);
    setCommitError(null);
    try {
      const res = await api.post<Omit<LastImport, 'at'>>(`/cases/${caseId}/import/commit`, {
        files: files.map(toCommitFile),
        skipDuplicates,
        review: reviewCounts(files),
      });
      notice.success(res.message);
      saveLastImport(caseId!, { summary: res.summary, message: res.message, at: new Date().toISOString(), ...(logged.length ? { issues: logged } : {}) });
      navigate(`/cases/${caseId}/import/result`);
    } catch (e) {
      setCommitError(e instanceof ApiError && (e.status === 0 || e.status >= 500)
        ? 'サーバーから取込結果を取得できませんでした。再度取り込む前に、取引一覧で登録状況を確認してください。'
        : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`mx-auto px-4 py-5 [overflow-wrap:anywhere] ${step !== 3 ? 'max-w-4xl' : 'max-w-7xl'}`}>
      <Breadcrumb
        items={[{ label: '案件一覧', to: '/' }, { label: caseData?.name ?? '案件', to: `/cases/${caseId}` }, { label: '追加取込' }]}
      />
      <h1 ref={heading} tabIndex={-1} className="mb-3 text-xl font-bold outline-none">通帳データの追加取込<span className="sr-only">・{STEPS[step - 1]}</span></h1>
      <Stepper step={step} />
      {loadError && <p className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-800">{loadError}</p>}
      <AccountTypeOptions />

      {/* 口座確認から戻ったときに依頼文の設定と回答を保持する。 */}
        <div hidden={step !== 1} className="card p-3 sm:p-5">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="取り込み方法">
            {([
              ['file', 'CSV・Excel', FileUp],
              ['ai', 'PDFをAIで処理', Sparkles],
            ] as const).map(([value, label, Icon]) => (
              <button type="button" key={value} aria-pressed={method === value} disabled={busy}
                className={`btn btn-sm ${method === value ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => { setMethod(value); setParseError(null); }}>
                <Icon size={16} aria-hidden="true" />{label}
              </button>
            ))}
          </div>

          {method === 'file' && (
            <div className="mt-4" inert={busy}>
              <FileDrop
                accept={FILE_TYPES}
                multiple
                files={picked}
                onChange={changeUploads}
                failedIndex={parseError?.details?.fileIndex}
                hint={`CSV・XLSX・TXT ／ 最大${MAX_FILES}ファイル・各10MBまで`}
                invalid={!!fileError}
                fileIssue={fileIssue}
              />
              {picked.length > 0 && <div className="mt-2 flex items-center justify-between text-sm">
                <span role="status">{picked.length} / {MAX_FILES} ファイル選択中</span>
                <button type="button" className="py-1 text-blue-800 underline" onClick={() => changeUploads([])}>すべて外す</button>
              </div>}
              {repeated.length > 0 && <p role="status" className="mt-2 rounded bg-amber-50 p-2 text-sm text-amber-900">
                「{[...new Set(repeated.map((f) => f.name))].join('」「')}」が複数選択されています。名前・サイズ・更新日時が同じです。
              </p>}
            </div>
          )}
          {parseError && method === 'file' && <ImportErrorBox {...parseError} files={picked} accept={FILE_TYPES}
            onReplace={changeUploads} onShowGuide={showGuide} />}
          <div inert={busy}>
            <FormatGuide
              caseId={caseId!}
              open={guideOpen}
              missing={parseError?.details ? missingColumnsOf(parseError.details)?.missing : undefined}
              onToggle={setGuideOpen}
              variant={method}
              stage={aiStage}
              onStage={changeStage}
              onPaste={(csv) => { setAiCsv(csv); setParseError(null); }}
            />
          </div>
          {/* AI の回答から読めなかったときは、貼り付け欄と「口座の確認へ」の間に出す */}
          {parseError && method === 'ai' && <ImportErrorBox {...parseError} files={picked} accept={FILE_TYPES} onShowGuide={showGuide} />}
          {fileError && <p role="alert" className="mt-3 rounded bg-red-50 p-3 text-sm text-red-800">{fileError}</p>}
          {parsedFrom && picked.length > 0 && !sameFiles(picked, parsedFrom) && (
            <p className="mt-3 text-sm text-amber-800">取込データが変わりました。次へ進むと口座や取引の修正内容がリセットされます。</p>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
            <button type="button" className="btn btn-secondary" onClick={() => navigate(`/cases/${caseId}`)}>
              キャンセル
            </button>
            {method === 'ai' && aiStage === 'ocr' ? (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => changeStage('classification')}>
                分類へ進む<ArrowRight size={16} aria-hidden="true" />
              </button>
            ) : <button type="button" className="btn btn-primary" onClick={parse} disabled={busy || picked.length === 0 || invalidFiles}>
              {busy ? '読み込み中…' : '口座の確認へ'}
              <ArrowRight size={16} />
            </button>}
          </div>
        </div>

      {step === 2 && (
        <div className="space-y-4">
          {wizard.files.length > 1 && <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span role="status" className="font-medium">口座番号の入力済み {wizard.files.length - missingAccounts.length} / {wizard.files.length}件</span>
            {missingAccounts.length > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={focusMissing}>未入力の口座へ</button>}
          </div>}
          {wizard.files.some((f) => f.isSplit) && (
            <p className="rounded bg-sky-50 px-3 py-2 text-sm text-sky-900">1つのファイルに複数の口座があったので、口座ごとに分けました。</p>
          )}
          {wizard.files.map((f, i) => (
            <section key={f.key} className="card p-4" aria-label={f.filename} inert={busy}>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{f.filename}</h3>
                <span className="text-sm text-slate-500">{num(f.rows.length)}行</span>
                {f.isSplit && <span className="rounded bg-sky-100 px-1.5 py-0.5 text-xs text-sky-900">分割</span>}
                {!f.account.accountNumber.trim()
                  ? <span className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">口座番号が未入力</span>
                  : <span className="rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-900">{f.detected ? '口座番号を自動検出' : '入力済み'}</span>}
              </div>
              <label className="mb-3 flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm">
                <input type="checkbox" className="mt-1" checked={!!f.aiClassified} onChange={(e) => {
                  const aiClassified = e.target.checked;
                  wizard.setFiles(list => list.map(file => file.key === f.key ? { ...file, aiClassified } : file));
                }} />
                <span>AIが分類したCSVです
                  <span className="block text-xs text-slate-600">元の分類を記録し、修正した取引を「設定 → AI分類の改善」に集計します。分類欄が空の場合は未分類として扱います。</span>
                </span>
              </label>
              <AccountForm
                compact
                idPrefix={`acc-${i}`}
                account={f.account}
                existing={caseData?.accounts ?? []}
                onChange={(patch) => wizard.setAccount(f.key, patch)}
                showRequired={showRequired}
              />
            </section>
          ))}
          <div className="flex justify-between gap-2">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setStep(1)}>
              <ArrowLeft size={16} />
              戻る
            </button>
            <button type="button" className="btn btn-primary" onClick={toPreview} disabled={busy}>
              {busy ? '確認中…' : '取込内容の確認へ'}
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div ref={filterBar} tabIndex={-1} className="card scroll-mt-24 space-y-3 p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-lg text-blue-900" role="status">{filter !== 'all' && '全体の'}取込予定 {num(summary.toImport)}件</strong>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
                confirmArea.current?.focus({ preventScroll: true });
                confirmArea.current?.scrollIntoView({ block: 'start' });
              }}>取込設定へ移動</button>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="表示する行">
              {filters.map(([key, label, count]) => (key === 'all' || count > 0 || key === filter) && (
                <button type="button" key={key} aria-pressed={filter === key}
                  className={`btn btn-sm min-h-10 ${filter === key ? 'btn-primary' : key === 'review' ? 'border-red-300 bg-red-50 text-red-800' : key === 'balance' ? 'border-amber-300 bg-amber-50 text-amber-900' : 'btn-secondary'}`}
                  onClick={() => { setLastChange(null); setFilter(key); }}>
                  {label} {num(count)}行
                </button>
              ))}
            </div>
            {activeCount > 0 && <p className="text-sm text-slate-700">{filterHints[filter]}</p>}
            {filter !== 'all' && !activeCount && (
              <p role="status" className="text-sm font-medium text-emerald-800">該当する行はありません。「すべて」で全体を確認できます。</p>
            )}
            {filter === 'all' && summary.duplicates > 0 && <p className="text-sm text-slate-700">
              重複した{num(summary.duplicates)}行は{skipDuplicates ? '除外予定' : '取込予定'}です。
            </p>}
            {checkFailed && <p role="alert" className="text-sm text-amber-800">重複を確認できませんでした。予定件数には重複の可能性がある行も含みます。取込時に再判定します。</p>}
          </div>

          {unknowns.length > 0 && (
            <section className="card border-amber-200 bg-amber-50 p-4 text-sm" aria-label="知らない分類">
              <h3 className="mb-1 font-semibold text-amber-900">CSV に設定に無い分類名があります</h3>
              <p className="mb-2 text-amber-900">分類は勝手に作りません。読み替え先を選んでください（選ばなければ未分類のまま取り込みます）。</p>
              <ul className="space-y-1.5">
                {unknowns.map((u) => (
                  <li key={u.name} className="flex flex-wrap items-center gap-2">
                    <span>
                      知らない分類: <strong>{u.name}</strong>（{num(u.count)}行）
                    </span>
                    <span aria-hidden>→</span>
                    <select
                      className="input w-auto py-1 text-sm"
                      aria-label={`「${u.name}」の読み替え先`}
                      value={u.chosen}
                      onChange={(e) => wizard.mapUnknownCategory(u.name, e.target.value)}
                    >
                      <option value="">未分類のまま</option>
                      {categories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {unreadableFlags > 0 && (
            <p className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">
              「要確認」の列に読めない値が{num(unreadableFlags)}行ありました。付箋なしにしています（付箋の列で付け直せます）。
            </p>
          )}

          {skippedFiles.length > 0 && (
            <section className="card border-slate-200 bg-slate-50 p-4 text-sm" aria-label="読み飛ばした行">
              <h3 className="mb-1 font-semibold">取引でない行を{num(skippedTotal)}行読み飛ばしました（繰越 など）</h3>
              <p className="mb-2 text-slate-600">日付も金額も無い行です。取り込みません。取引だった場合は、下の表で行を足して入れてください。</p>
              {skippedFiles.map((f) => (
                <div key={f.key} className="mb-2 last:mb-0">
                  {skippedFiles.length > 1 && <div className="font-medium">{f.filename}</div>}
                  <ul className="space-y-0.5">
                    {f.skipped.map((r) => (
                      <li key={r.line} className="tabular-nums">
                        {r.line}行目: {r.description || '（摘要なし）'}
                        {r.balance !== null && `　残高 ${num(r.balance)}`}
                      </li>
                    ))}
                  </ul>
                  {f.openingBalance !== null && (
                    <p className="mt-1 text-slate-600">残高 {num(f.openingBalance)} を、1行目の残高を確かめる出発点にしています。</p>
                  )}
                </div>
              ))}
            </section>
          )}

          {learningCandidates.length > 0 && (
            <section className="card p-3 sm:p-4" aria-label="分類パターンの学習候補">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles size={18} className="text-blue-700" aria-hidden />
                <h3 className="font-semibold">分類パターンの学習候補</h3>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-sm font-medium text-blue-900">{num(learningCandidates.length)}件</span>
              </div>
              <p className="mt-1 text-sm text-slate-600">自動では登録されません。取込完了後に、次回から使う分類ルールを選べます。</p>
              <details className="group mt-1 text-sm">
                <summary className="w-fit cursor-pointer py-2 font-medium text-blue-800">
                  <span className="group-open:hidden">候補を見る</span><span className="hidden group-open:inline">候補を閉じる</span>
                </summary>
                <p className="mb-2 text-slate-600">アプリの予測とAI・CSVの分類が異なる取引を、摘要と分類ごとにまとめています。</p>
                <ul className="max-h-72 divide-y divide-slate-200 overflow-y-auto rounded-lg bg-slate-50 px-3" aria-label="取込予定の学習候補">
                  {learningCandidates.map(candidate => (
                    <li key={candidate.key} className="flex items-start justify-between gap-2 py-2">
                      <div className="min-w-0 [overflow-wrap:anywhere]">
                        <p className="font-medium">{candidate.description}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <span className="text-slate-600">アプリの予測　{candidate.autoCategory || '予測なし'}</span>
                          <span className="rounded bg-blue-100 px-2 py-1 text-blue-950">AI・CSVの分類　<strong>{candidate.category}</strong></span>
                        </div>
                      </div>
                      <span className="shrink-0 text-slate-600">{num(candidate.count)}行</span>
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          )}

          {wizard.files.map((f) => (
            <PreviewTable
              key={`${f.key}-${filter}`}
              filter={filter}
              skipDuplicates={skipDuplicates}
              file={f}
              rows={checked.get(f.key) ?? []}
              actions={{
                updateRow: wizard.updateRow,
                applyEdit: (...args) => { setLastChange(null); wizard.applyEdit(...args); },
                deleteRows: (...args) => { setLastChange(null); wizard.deleteRows(...args); },
              }}
              onExclude={(keys, excluded, label) => {
                wizard.setExcluded(f.key, keys, excluded);
                // 行が絞り込みから消える場合と一括操作では、表の外からも取り消せるようにする。
                setLastChange(filter === 'all' && keys.size === 1 ? null : {
                  fileKey: f.key, keys, excluded,
                  message: `${wizard.files.length > 1 ? f.filename + ' ' : ''}${label}${excluded ? 'を対象外にしました' : 'の対象外を解除しました'}`,
                });
              }}
              categories={categories}
              era={{
                existing: pickCompatibleAccount(accountPeriods, f.account),
                referenceDate: caseData?.referenceDate ?? null,
                today,
                onApply: applyEraTo,
              }}
            />
          ))}

          {lastChange && checked.get(lastChange.fileKey)?.some(row => lastChange.keys.has(row.key)) && (
            <div className="sticky bottom-2 z-10 mx-auto flex max-w-xl items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2 text-sm text-blue-950 shadow-sm">
              <span role="status" className="[overflow-wrap:anywhere]">{lastChange.message}</span>
              <button type="button" className="btn btn-secondary min-h-10" onClick={() => {
                wizard.setExcluded(lastChange.fileKey, lastChange.keys, !lastChange.excluded);
                setLastChange(null);
              }}>取り消す</button>
            </div>
          )}

          <div ref={confirmArea} tabIndex={-1} className="card scroll-mt-24 space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">取込設定</h2>
              <button type="button" className="btn btn-secondary btn-sm min-h-9" onClick={() => {
                setLastChange(null);
                setFilter(returnFilter);
                filterBar.current?.focus({ preventScroll: true });
                filterBar.current?.scrollIntoView({ block: 'start' });
              }}>{returnFilter === 'review' ? '要確認の行を見る' : returnFilter === 'excluded' ? '対象外の行を見る'
                : returnFilter === 'duplicate' ? '重複の行を見る' : '明細に戻る'}</button>
            </div>
            <div role="status" className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-950">
              <strong className="text-lg">取込予定 {num(summary.toImport)}件</strong>
              <p>全{num(summary.rows + summary.excluded)}行のうち、対象外 {num(summary.excluded)}行・重複除外 {num(skipDuplicates ? summary.duplicates : 0)}行</p>
              {filter !== 'all' && <p>絞り込みで非表示の行も含みます。</p>}
            </div>
            <fieldset disabled={busy} className="min-w-0 space-y-2 text-sm">
              <legend className="font-medium">取込済みの取引との重複{!checkFailed && `（${num(summary.duplicates)}行）`}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {[true, false].map(skip => (
                  <label key={String(skip)} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 ${skipDuplicates === skip ? 'border-blue-600 bg-blue-50 text-blue-950' : 'border-slate-300'}`}>
                    <input type="radio" name="duplicates" checked={skipDuplicates === skip} onChange={() => setSkipDuplicates(skip)} />
                    {skip ? '重複を除く（推奨）' : '重複も取り込む'}
                  </label>
                ))}
              </div>
              {checkFailed && <p className="text-amber-900">重複を確認できなかったため、予定件数に重複が含まれる可能性があります。</p>}
              <p className={skipDuplicates ? 'text-slate-600' : 'font-medium text-amber-900'}>
                {skipDuplicates ? '取込時にもう一度重複を確認します。' : '登録済みの取引も再登録されます。二重計上にご注意ください。'}
              </p>
            </fieldset>
            {noBalanceFiles.length > 0 && (
              <div className={`rounded-lg px-3 pt-3 text-sm ${needsBalanceConsent ? 'bg-amber-50 text-amber-950' : 'bg-slate-50'}`}>
                <p className="font-medium">残高の列がないため、金額を照合できません。</p>
                <p className="text-xs [overflow-wrap:anywhere]">{noBalanceFiles.map(f => f.filename).join('、')}</p>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">
                  <input type="checkbox" required disabled={busy} checked={allowNoBalance} onChange={e => setAllowNoBalance(e.target.checked)} />
                  残高なしで取り込む（必須）
                </label>
              </div>
            )}
            {issues.length > 0 && (
              <section aria-label="取込前の確認" className="space-y-2 rounded-lg border border-red-200 bg-red-50/40 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-red-900">取込前の確認 {num(issues.length)}行</h3>
                  <SaveIssueLogButton issues={issues} caseName={caseName} />
                </div>
                <ul className="list-disc space-y-0.5 pl-5">
                  {skipIssues > 0 && <li className="text-red-900">
                    <strong>取り込まない {num(skipIssues)}行</strong>: 入力エラー・要確認が残っています。「編集」で直すと取り込めます。
                    直さずに進めると、この行を対象外にして残りを取り込みます。
                  </li>}
                  {warnIssues > 0 && <li className="text-amber-900">
                    <strong>このまま取り込む {num(warnIssues)}行</strong>: 記載の残高と計算の残高が合いません。通帳と見比べてください。
                  </li>}
                </ul>
                <ImportIssueList issues={issues} label="取込前の確認の行" onEdit={(i) => setIssueEditing({ fileKey: i.fileKey, rowKey: i.rowKey })} />
                <p className="text-xs text-slate-600">「記録を保存」は、この一覧（前後の取引つき）を Excel で開ける CSV に保存します。通帳と突き合わせるときや、後で見直すときに使えます。</p>
              </section>
            )}
            {commitBlockers.length > 0 && (
              <div role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-950">
                <p className="font-semibold">取込前に確認してください</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {commitBlockers.map((m) => <li key={m}>{m}</li>)}
                </ul>
              </div>
            )}
            {commitError && (
              <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">
                <strong className="block">取込の完了を確認できませんでした</strong>
                {commitError}
              </p>
            )}
            <div className="flex flex-col-reverse justify-between gap-2 border-t border-slate-200 pt-3 sm:flex-row">
              <button type="button" className="btn btn-secondary min-h-11" disabled={busy} onClick={() => setStep(2)}>
                <ArrowLeft size={16} />
                口座の確認に戻る
              </button>
              <button type="button" className="btn btn-success min-h-11" onClick={requestCommit} disabled={busy || needsBalanceConsent || commitBlockers.length > 0}>
                <Upload size={16} />
                {busy ? '取り込み中…' : issues.length ? '確認して取り込む' : `${num(summary.toImport)}件を取り込む`}
              </button>
            </div>
          </div>
          {confirming && (
            <Dialog open onClose={() => setConfirming(false)} title="取込前の確認" size="xl" footer={<>
              <SaveIssueLogButton issues={issues} caseName={caseName} className="sm:mr-auto" />
              <button type="button" className="btn btn-secondary min-h-11" data-autofocus onClick={() => {
                setConfirming(false);
                confirmArea.current?.scrollIntoView({ block: 'start' });
              }}>戻って直す</button>
              <button type="button" className="btn btn-success min-h-11" onClick={() => commit(commitFiles, issues)}>
                <Upload size={16} />
                {skipIssues ? `${num(skipIssues)}行を除いて${num(toImportAfter)}件を取り込む` : `${num(toImportAfter)}件を取り込む`}
              </button>
            </>}>
              <div className="space-y-3 text-sm">
                <p>取り込む前に、次の{num(issues.length)}行を確認してください。</p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {skipIssues > 0 && <li className="text-red-900">
                    <strong>取り込まない {num(skipIssues)}行</strong>: このまま進めると、この行は対象外にして取り込みません（あとから足すときは、直したファイルを取り込むか取引一覧で入力します）。
                  </li>}
                  {warnIssues > 0 && <li className="text-amber-900"><strong>このまま取り込む {num(warnIssues)}行</strong>: 残高が合いませんが、そのまま取り込みます。</li>}
                </ul>
                <ImportIssueList issues={issues} label="確定前に確認する行" />
                <p className="text-xs text-slate-600">記録は取込の結果の画面からも保存できます（このタブを閉じるまで）。</p>
              </div>
            </Dialog>
          )}
          {editingFile && editingIndex >= 0 && (
            <EditRowDialog
              key={issueEditing!.rowKey}
              file={editingFile}
              index={editingIndex}
              categories={categories}
              referenceDate={caseData?.referenceDate ?? null}
              canMove={false}
              onClose={() => setIssueEditing(null)}
              onApply={(edit) => {
                setLastChange(null);
                wizard.applyEdit(editingFile.key, issueEditing!.rowKey, edit);
                setIssueEditing(null);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
