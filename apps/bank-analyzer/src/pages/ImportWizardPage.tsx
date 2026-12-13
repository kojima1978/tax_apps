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
import { missingColumnsOf, type ImportErrorDict } from '../../server/lib/import/errors';
import { AccountForm, AccountTypeOptions } from './import/AccountForm';
import { FORMAT_GUIDE_ID, FormatGuide } from './import/FormatGuide';
import { saveLastImport, type LastImport } from './import/lastImport';
import { PreviewTable } from './import/PreviewTable';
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
  toEditFiles,
  unknownCategories,
  unreadableFlagCount,
  type ParsedPreviewFile,
} from './import/wizardRows';

const MAX_FILES = 10;
const ACCEPT = /\.(csv|xlsx|txt)$/i;
function fileIssue(file: File) {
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

// 読み取りエラーの詳細（どの行・どの列・どう直すか）
function ParseErrorBox({ message, details, onShowGuide }: { message: string; details: ImportErrorDict | null; onShowGuide: () => void }) {
  const columns = details ? missingColumnsOf(details) : null;
  const facts = details
    ? [
        ['行', details.line_number],
        ['列', details.column_name],
        ...(columns ? [] : [['期待する値', details.expected_value], ['実際の値', details.actual_value]]),
        ['値の例', details.sample_values.length ? details.sample_values.join('、') : null],
        ['試した文字コード', details.tried_encodings.length ? details.tried_encodings.join('、') : null],
      ].filter(([, v]) => v !== null && v !== '')
    : [];
  return (
    <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
      {details && <p className="mb-1 text-xs font-semibold">{details.type_label}</p>}
      <p className="font-semibold">{message}</p>
      {facts.length > 0 && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {facts.map(([k, v]) => (
            <div key={String(k)} className="contents">
              <dt className="text-red-700">{k}</dt>
              <dd>{String(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      {columns && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1">
          {[
            ['足りない列', columns.missing, 'bg-red-200 text-red-900'],
            ['ファイルにあった列', columns.found, 'bg-white text-slate-700 border border-red-200'],
          ].map(([label, names, chip]) => (
            <div key={label as string} className="contents">
              <dt className="text-red-700">{label as string}</dt>
              <dd className="flex flex-wrap gap-1">
                {(names as string[]).length === 0 && <span>（なし）</span>}
                {(names as string[]).map((n) => (
                  <span key={n} className={`rounded px-1.5 py-0.5 text-xs ${chip as string}`}>
                    {n}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {details?.suggestion && !columns && <p className="mt-2 whitespace-pre-line">{details.suggestion}</p>}
      {details?.type === 'format' && (
        <p className="mt-2">
          <a
            href={`#${FORMAT_GUIDE_ID}`}
            className="font-semibold underline"
            onClick={(e) => {
              e.preventDefault();
              onShowGuide();
            }}
          >
            取込できる形式を見る
          </a>
        </p>
      )}
    </div>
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
  const [parseError, setParseError] = useState<{ message: string; details: ImportErrorDict | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showRequired, setShowRequired] = useState(false);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [filter, setFilter] = useState<PreviewFilter>('all');
  const [checkFailed, setCheckFailed] = useState(false);
  const filterBar = useRef<HTMLDivElement>(null);
  const confirmArea = useRef<HTMLDivElement>(null);
  const [allowNoBalance, setAllowNoBalance] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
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
  const unknowns = useMemo(() => unknownCategories(wizard.files), [wizard.files]);
  const unreadableFlags = useMemo(() => unreadableFlagCount(wizard.files), [wizard.files]);
  const learningCandidates = useMemo(() => patternLearningCandidates(wizard.files), [wizard.files]);

  const showGuide = () => {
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
      wizard.setFiles(toEditFiles(res.files));
      setCategories(res.categories);
      setAccountPeriods(res.accountPeriods);
      setParsedFrom(picked);
      setShowRequired(false);
      setAllowNoBalance(false);
      setStep(2);
    } catch (e) {
      setParseError({ message: errorMessage(e), details: e instanceof ApiError ? (e.details as ImportErrorDict | null) : null });
    } finally {
      setBusy(false);
    }
  };

  // 重複は手順2で決めた口座で判定し直してから見せる（プレビューはファイルから読めた口座番号で
  // 判定しているので、口座を選んだファイルは「重複 0件」のままになる）。
  // 判定し直せなくても先へは進める（確定時にサーバがもう一度判定する）
  const checkDuplicates = async (files: typeof wizard.files) => {
    try {
      const res = await api.post<{ files: DuplicateCheck[] }>(`/cases/${caseId}/import/check`, { files: files.map(toCommitFile) });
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

  const commitBlockers = [
    summary.inputErrors > 0 && `入力エラーの行が${summary.inputErrors}行あります。直すか取込対象から外してください。`,
    summary.openIssues > 0 &&
      `要確認の行が${summary.openIssues}行あります。直すか、「このままでよい」を押すか、取込対象から外してください。`,
    summary.rows === 0 && '取り込む行がありません。',
    summary.rows > 0 && !summary.toImport && 'すべての取引が重複のため除外されます。',
    noBalanceFiles.length > 0 && !allowNoBalance && '残高の列が無いファイルがあります。残高なしで取り込む場合は確認欄にチェックしてください。',
  ].filter((m): m is string => typeof m === 'string');

  const commit = async () => {
    if (commitBlockers.length) return;
    setBusy(true);
    setCommitError(null);
    try {
      const res = await api.post<Omit<LastImport, 'at'>>(`/cases/${caseId}/import/commit`, {
        files: wizard.files.map(toCommitFile),
        skipDuplicates,
        review: reviewCounts(wizard.files),
      });
      notice.success(res.message);
      saveLastImport(caseId!, { summary: res.summary, message: res.message, at: new Date().toISOString() });
      navigate(`/cases/${caseId}/import/result`);
    } catch (e) {
      setCommitError(errorMessage(e));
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
                accept=".csv,.xlsx,.txt"
                multiple
                files={picked}
                onChange={(f) => {
                  setUploads(f);
                  setParseError(null);
                }}
                hint={`CSV・XLSX・TXT ／ 最大${MAX_FILES}ファイル・各10MBまで`}
                invalid={!!fileError || parseError !== null}
                fileIssue={fileIssue}
              />
              {picked.length > 0 && <div className="mt-2 flex items-center justify-between text-sm">
                <span role="status">{picked.length} / {MAX_FILES} ファイル選択中</span>
                <button type="button" className="py-1 text-blue-800 underline" onClick={() => { setUploads([]); setParseError(null); }}>すべて外す</button>
              </div>}
              {repeated.length > 0 && <p role="status" className="mt-2 rounded bg-amber-50 p-2 text-sm text-amber-900">
                「{[...new Set(repeated.map((f) => f.name))].join('」「')}」が複数選択されています。名前・サイズ・更新日時が同じです。
              </p>}
            </div>
          )}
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
          {fileError && <p role="alert" className="mt-3 rounded bg-red-50 p-3 text-sm text-red-800">{fileError}</p>}
          {parsedFrom && picked.length > 0 && !sameFiles(picked, parsedFrom) && (
            <p className="mt-3 text-sm text-amber-800">取込データが変わりました。次へ進むと口座や取引の修正内容がリセットされます。</p>
          )}
          {parseError && <ParseErrorBox {...parseError} onShowGuide={showGuide} />}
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
              <strong className="text-lg text-blue-900" role="status">取込予定 {num(summary.toImport)}件</strong>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
                confirmArea.current?.focus({ preventScroll: true });
                confirmArea.current?.scrollIntoView({ block: 'start' });
              }}>取込設定へ移動</button>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="表示する行">
              {filters.map(([key, label, count]) => (key === 'all' || count > 0 || key === filter) && (
                <button type="button" key={key} aria-pressed={filter === key}
                  className={`btn btn-sm ${filter === key ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setFilter(key)}>
                  {label} {num(count)}行
                </button>
              ))}
            </div>
            <p className="text-sm text-slate-600">
              {filter === 'all' ? '「編集」で修正できます。取り込まない行は「対象外」にチェックしてください。'
                : '表示だけを絞り込んでいます。取込予定件数には表示していない行も含まれます。'}
            </p>
            {filter !== 'all' && !activeCount && (
              <p role="status" className="text-sm font-medium text-emerald-800">該当する行はありません。「すべて」で全体を確認できます。</p>
            )}
            {summary.duplicates > 0 && <p className="text-sm text-slate-700">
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
            <section className="card border-blue-200 bg-blue-50/40 p-4" aria-label="分類パターンの学習候補">
              <div className="flex items-start gap-2">
                <Sparkles size={18} className="mt-0.5 shrink-0 text-blue-700" aria-hidden />
                <div>
                  <h3 className="font-semibold">分類パターンの学習候補が{num(learningCandidates.length)}件あります</h3>
                  <p className="mt-0.5 text-sm text-slate-600">
                    ここでは設定を変更しません。取引を取り込んだ後の結果画面で、登録する候補と適用範囲を確認できます。
                  </p>
                </div>
              </div>
            </section>
          )}

          {wizard.files.map((f) => (
            <PreviewTable
              key={`${f.key}-${filter}`}
              filter={filter}
              skipDuplicates={skipDuplicates}
              file={f}
              rows={checked.get(f.key) ?? []}
              actions={wizard}
              categories={categories}
              era={{
                existing: pickCompatibleAccount(accountPeriods, f.account),
                referenceDate: caseData?.referenceDate ?? null,
                today,
                onApply: applyEraTo,
              }}
            />
          ))}

          <div ref={confirmArea} tabIndex={-1} className="card scroll-mt-24 space-y-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">取込設定</h2>
              <button type="button" className="text-sm text-blue-800 underline" onClick={() => {
                if (summary.inputErrors + summary.openIssues > 0) setFilter('review');
                filterBar.current?.focus({ preventScroll: true });
                filterBar.current?.scrollIntoView({ block: 'start' });
              }}>{summary.inputErrors + summary.openIssues > 0 ? '要確認の行を見る' : '明細に戻る'}</button>
            </div>
            {filter !== 'all' && <p className="text-sm text-blue-900">表示条件にかかわらず、全ファイルの取込対象行を取り込みます。</p>}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} />
              <span>
                取込済みの取引と重複する行は取り込まない
                <span className="block text-xs text-slate-500">重複かどうかは、取り込む時点の案件の取引でもう一度判定します。</span>
              </span>
            </label>
            {noBalanceFiles.length > 0 && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={allowNoBalance} onChange={(e) => setAllowNoBalance(e.target.checked)} />
                <span>
                  残高の列が無いファイル（{noBalanceFiles.map((f) => f.filename).join('、')}）をこのまま取り込む
                  <span className="block text-xs text-slate-500">残高の突き合わせができないため、金額の読み違いに気づけません。</span>
                </span>
              </label>
            )}
            {commitBlockers.map((m) => (
              <p key={m} className="text-sm text-amber-800">
                {m}
              </p>
            ))}
            {commitError && (
              <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">
                {commitError}
              </p>
            )}
          </div>

          <div className="flex justify-between gap-2">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setStep(2)}>
              <ArrowLeft size={16} />
              戻る
            </button>
            <button type="button" className="btn btn-success" onClick={commit} disabled={busy || commitBlockers.length > 0}>
              <Upload size={16} />
              {busy ? '取り込み中…' : `${num(summary.toImport)}件を取り込む`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
