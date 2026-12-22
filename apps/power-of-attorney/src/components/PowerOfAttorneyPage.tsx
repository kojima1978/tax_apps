import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronDown, CircleAlert, Database, ExternalLink, Eye, FilePenLine, Landmark, Pencil, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react';
import {
  usePowerOfAttorneyForm,
  type DateMode,
  type DeceasedForm,
  type DirectoryMessage,
  type PrincipalForm,
  type Subject,
} from '@/hooks/usePowerOfAttorneyForm';
import { CompanyField } from '@/components/ui/CompanyField';
import { KIND_OPTIONS, RadioGroup, Section, TextField, WarekiDateField, inputClass } from '@/components/powerOfAttorney/FormFields';
import { DeceasedPickerDialog } from '@/components/powerOfAttorney/DeceasedPickerDialog';
import { POA_DIRECTORY_URL, PrincipalPickerDialog } from '@/components/powerOfAttorney/PrincipalPickerDialog';
import { DialogOverlay, dialogCancelButtonClass, dialogPrimaryButtonClass } from '@/components/ui/ConfirmDialog';
import { POA_PAGE_STYLE } from '@/components/powerOfAttorney/PowerOfAttorneySheetView';
import { PreviewPane, sheetDomId } from '@/components/powerOfAttorney/PreviewPane';
import '@/components/powerOfAttorney/powerOfAttorney.css';
import { StaffCombobox } from '@/components/powerOfAttorney/StaffCombobox';
import { MATTER_PRESETS, editedText, splitExtraMatters } from '@/utils/powerOfAttorney/matters';
import { usesMessenger, type DocumentKind, type NameMode } from '@/utils/powerOfAttorney/record';
import { deceasedDiffersFromRecord, slotDiffersFromRecord } from '@/utils/powerOfAttorney/principalLink';
import { exportFileName } from '@/utils/exportFileName';
import { nextTab, tabStatuses, type InputTab } from '@/utils/powerOfAttorney/tabStatus';
import { COMPANY_DIRECTORY_URL } from '@/constants/navigation';

// 定型文は全社共通なので、押す前に確かめる
const REGISTER_CONFIRM = '定型文は全社共通です。この文面を委任事項マスタに登録しますか？\n（「委任事項マスタ」で直し・削除ができます）';

// 資料が必要な人で3つに分ける。亡くなった方なら相続人が委任者、存命なら本人（個人・法人）が委任者
const SUBJECT_OPTIONS: { value: Subject; label: string }[] = [
  { value: 'deceased', label: '亡くなった方（被相続人）' },
  { value: 'individual', label: '存命の個人（本人）' },
  { value: 'corporate', label: '法人' },
];
const PRINCIPALS_TITLE: Record<Subject, string> = {
  deceased: '委任者（相続人）',
  individual: '委任者（本人）',
  corporate: '委任者（法人）',
};
const DATE_OPTIONS: { value: DateMode; label: string }[] = [
  { value: 'blank', label: '空欄（手書き）' },
  { value: 'pick', label: '日付を選ぶ' },
];
const DOCUMENT_OPTIONS: { value: DocumentKind; label: string }[] = [
  { value: 'both', label: '委任状＋復代理委任状' },
  { value: 'principal', label: '委任状だけ' },
  { value: 'subdelegate', label: '復代理委任状だけ' },
];
const INHERITANCE_DOCUMENT_OPTIONS: typeof DOCUMENT_OPTIONS = [
  ...DOCUMENT_OPTIONS,
  { value: 'principal-messenger', label: '委任状＋使者証明書' },
  { value: 'messenger', label: '使者証明書だけ' },
];
const NAME_MODE_OPTIONS: { value: NameMode; label: string }[] = [
  { value: 'printed', label: '印字する' },
  { value: 'signature', label: '空欄（自署）' },
];
const PRINT_OPTIONS: { value: 'print' | 'blank'; label: string }[] = [
  { value: 'print', label: '印字する' },
  { value: 'blank', label: '空欄（手書き）' },
];

const jumpTo = (target: HTMLElement | null) => {
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'start' });
};

// 文字だけのボタンは小さい（16px）ので、スマホ幅でだけ押せる高さ（44px）を取る
const touchClass = 'min-h-11 sm:min-h-0';

const linkButtonClass =
  `flex items-center gap-1 ${touchClass} text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50 disabled:no-underline`;

/** 見出しの横の「DBを開く」。入力が消えないよう別のタブで開く */
const DirectoryLink = ({ tab }: { tab: 'deceased' | 'people' }) => (
  <a
    href={tab === 'people' ? `${POA_DIRECTORY_URL}?tab=people` : POA_DIRECTORY_URL}
    target="_blank"
    rel="noopener"
    className={`flex items-center gap-1 ${touchClass} text-xs text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline`}
  >
    <ExternalLink className="w-3.5 h-3.5" /> DBを開く
  </a>
);

// 左右に並べて出す幅（Tailwind の lg）。これより狭いと入力の下にプレビューが来る
const SIDE_BY_SIDE_QUERY = '(min-width: 1024px)';

const positiveId = (value: string | null) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : undefined;
};

/**
 * 委任状・復代理委任状を作る画面。入力は保存しない（印刷して PDF にしたら閉じる前提）。
 * 被相続人・委任者はDBから呼び出せ、「…DBに登録」を押したときだけ残る
 * （`?principal=` で1人目に入り、`?deceased=` で被相続人と相続人全員が入る）。
 * 受任者は見出しの「会社」、復代理人は社員台帳から選ぶ。
 */
export const PowerOfAttorneyPage = ({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) => {
  const [searchParams] = useSearchParams();
  const form = usePowerOfAttorneyForm({
    principalId: positiveId(searchParams.get('principal')),
    deceasedId: positiveId(searchParams.get('deceased')),
  });
  const { dirty } = form;
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const [deceasedPickerOpen, setDeceasedPickerOpen] = useState(false);
  // 委任者DBから選んだ人を入れる先（欄の id か、欄を足す 'new'）
  const [principalPickerTarget, setPrincipalPickerTarget] = useState<number | 'new' | null>(null);
  const [editingMatter, setEditingMatter] = useState<string | null>(null);
  const [inputTab, setInputTab] = useState<InputTab>('settings');
  const formRef = useRef<HTMLDivElement>(null);
  const panelScrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = headerRef.current;
    const root = header?.parentElement;
    if (!header || !root) return;
    const observer = new ResizeObserver(() => root.style.setProperty('--poa-header-height', `${header.offsetHeight}px`));
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  const errorCount = Object.keys(form.birthErrors).length;
  const { company } = form;
  // 使者証明書だけ（委任状を刷らない）か、職員を使者として立てるか
  const isMessenger = form.documents === 'messenger';
  const withMessenger = usesMessenger(form.documents);
  const staffRole = withMessenger ? '使者' : '復代理人';
  const hasStaff = form.documents !== 'principal';
  const tabs: { id: InputTab; label: string }[] = [
    { id: 'settings', label: '基本設定' },
    { id: 'principals', label: '委任者' },
    ...(!isMessenger ? [{ id: 'matters' as const, label: '委任事項' }] : []),
    { id: 'agent', label: isMessenger ? '証明者・使者' : hasStaff ? `受任者・${staffRole}` : '受任者' },
  ];
  const activeTab = isMessenger && inputTab === 'matters' ? 'settings' : inputTab;
  const statuses = tabStatuses({
    birthErrorKeys: Object.keys(form.birthErrors),
    principalNames: form.principals.map(({ name }) => name),
    matterCount: form.matters.length,
    isMessenger,
    staffRole,
    hasStaff,
    hasSubAgent: Boolean(form.subAgent),
  });
  // 折りたたんだ「印字・日付の設定」の見出しに今の設定を出す（開かなくても分かるように）
  const outputSummary = [
    ...(!isMessenger ? [`住所等${form.printDetails ? '印字' : '空欄'}`, `氏名${form.nameMode === 'printed' ? '印字' : '自署'}`] : []),
    form.dateMode === 'pick' && form.date ? form.date : '日付空欄',
  ].join('・');

  const selectTab = (tab: InputTab) => {
    if (activeTab === tab) return;
    setInputTab(tab);
    if (panelScrollRef.current) panelScrollRef.current.scrollTop = 0;
    const formTop = formRef.current?.getBoundingClientRect().top;
    const headerBottom = headerRef.current?.getBoundingClientRect().bottom;
    if (formTop !== undefined && headerBottom !== undefined && formTop < headerBottom) {
      formRef.current?.scrollIntoView({ block: 'start' });
    }
  };
  const handleTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number;
    switch (event.key) {
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    const tab = tabs[next].id;
    selectTab(tab);
    document.getElementById(`poa-tab-${tab}`)?.focus();
  };

  // 委任者の欄に入ったら、その人の紙をプレビューに出す（同じ欄の中を移る間は動かさない）
  const revealedSlot = useRef<number | null>(null);
  const revealSheetsOf = (index: number) => {
    if (revealedSlot.current === index || !window.matchMedia(SIDE_BY_SIDE_QUERY).matches) return;
    revealedSlot.current = index;
    const sheet = form.sheets.find((s) => s.key.startsWith(`${index}-`));
    if (sheet) document.getElementById(sheetDomId(sheet.key))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const leaveSlot = (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) revealedSlot.current = null;
  };

  // 押したボタンは消えるので、フォーカスを body へ落とさず次に使う場所へ移す
  const removeSlot = (id: number) => {
    flushSync(() => form.removePrincipal(id));
    (document.getElementById('poa-slot-undo') ?? document.getElementById('poa-add-principal'))?.focus();
  };
  const undoSlot = () => {
    const id = form.slotUndo?.slot.id;
    flushSync(form.undoSlot);
    document.getElementById(`poa-pick-${id}`)?.focus();
  };

  const checkedMatterCount = form.availableMatters.filter(({ id }) => form.selection[id]?.checked).length;
  const extraMatterCount = splitExtraMatters(form.extraMatters).length;
  const printBlocker =
    errorCount > 0 ? `日付の誤りを直してください（${errorCount}か所）` : !isMessenger && form.matters.length === 0 ? '委任事項を選んでください' : '';

  const handlePrint = () => {
    if (printBlocker) {
      const target = errorCount > 0
        ? formRef.current?.querySelector<HTMLElement>('fieldset [aria-invalid="true"]')
        : document.getElementById('poa-matters');
      if (!target) return;
      const panel = target.closest<HTMLElement>('[role="tabpanel"]');
      const tab = tabs.find(({ id }) => panel?.id === `poa-panel-${id}`);
      if (tab && tab.id !== activeTab) flushSync(() => setInputTab(tab.id));
      jumpTo(target);
      return;
    }
    // PDF に保存するときの既定のファイル名は document.title から付く
    const previous = document.title;
    const subject = form.subject === 'deceased' ? form.deceased.name : form.principals[0]?.name ?? '';
    document.title = exportFileName([subject, isMessenger ? '使者証明書' : '委任状'], 'pdf').replace(/\.pdf$/, '');
    window.print();
    document.title = previous;
  };

  return (
    // 広い画面では入力とプレビューを左右に並べ、それぞれの中だけをスクロールさせる
    // （ページごとスクロールすると、下の入力欄を触っている間プレビューが関係ない紙へ流れる）
    <div className="poa-root w-full lg:flex lg:min-h-0 lg:flex-1 lg:flex-col print:block">
      <style>{POA_PAGE_STYLE}</style>
      <header ref={headerRef} className="poa-header no-print sticky top-0 z-10 lg:static lg:shrink-0">
        {/* 狭い画面では右のボタンを次の行へ回す（横へはみ出すと画面ごと横スクロールになる） */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-3 py-2 sm:px-6 lg:flex lg:gap-x-3 lg:px-4 lg:py-1.5">
          <div className="flex min-w-0 items-center gap-x-3">
            <a href="/inheritance-tax-docs/" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-emerald-400 lg:hidden" aria-label="書類リストに戻る" title="書類リストに戻る">
              <ArrowLeft className="h-4 w-4" />
            </a>
            <div className="min-w-0">
              <h1 className="flex items-center gap-2 whitespace-nowrap text-xl font-bold tracking-tight sm:text-2xl lg:text-lg">
                <FilePenLine className="hidden h-5 w-5 text-emerald-700 lg:block" aria-hidden="true" />
                <span className="sm:hidden">委任状</span>
                <span className="hidden sm:inline">委任状を作る</span>
              </h1>
            </div>
          </div>
          {/* 受任者（＝この会社）を切り替える */}
          <div className="poa-company col-span-2 min-w-0 lg:order-1 lg:ml-auto">
            <CompanyField />
          </div>
          {/* 狭い画面では会社の下に1行で（会社名と並べると両方が切れて、理由が2行に折れていた） */}
          {printBlocker && (
            <p id="poa-print-status" role="status" className={`col-span-2 flex items-center gap-1 text-xs font-medium leading-snug lg:order-2 lg:max-w-none lg:shrink-0 lg:whitespace-nowrap ${errorCount ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-300'}`}>
              <CircleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <button type="button" onClick={handlePrint} className="min-h-9 text-left underline underline-offset-2">{printBlocker}</button>
            </p>
          )}
          <div className="col-start-2 row-start-1 flex items-center justify-end gap-2 lg:order-3 lg:col-auto lg:row-auto">
            <a href="/power-of-attorney/financial-procedures" target="_blank" rel="noopener" aria-label="金融機関手続きDB" title="金融機関手続きDBを別タブで開く" className="poa-secondary flex min-h-11 min-w-11 items-center justify-center rounded-lg lg:hidden">
              <Landmark className="h-4 w-4 shrink-0" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => jumpTo(document.getElementById('poa-preview'))}
              aria-label="プレビューへ"
              title="プレビューへ"
              className="poa-secondary flex min-h-11 min-w-11 items-center justify-center rounded-lg lg:hidden"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handlePrint}
              title={printBlocker || '印刷（PDF に保存する場合は送信先で「PDF に保存」）'}
              aria-label="印刷・PDF"
              aria-describedby={printBlocker ? 'poa-print-status' : undefined}
              className="poa-primary flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-bold sm:px-4"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span className="sm:hidden">印刷</span>
              <span className="hidden sm:inline">印刷・PDF</span>
            </button>
          </div>
        </div>
      </header>

      <div className="poa-workspace flex flex-col lg:flex-1 lg:flex-row lg:min-h-0 print:block">
        <div ref={formRef} className="poa-form no-print w-full lg:flex lg:min-h-0 lg:w-[clamp(450px,40vw,600px)] lg:shrink-0 lg:flex-col">
          <div className="poa-tabs sticky z-[6] flex overflow-x-auto px-3 sm:px-5 lg:static lg:shrink-0 lg:px-2" role="tablist" aria-label="委任状の入力項目">
            {tabs.map((item, index) => (
              <button
                key={item.id}
                id={`poa-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={activeTab === item.id}
                aria-controls={`poa-panel-${item.id}`}
                tabIndex={activeTab === item.id ? 0 : -1}
                onClick={() => selectTab(item.id)}
                onKeyDown={(event) => handleTabKey(event, index)}
                title={statuses[item.id]?.title}
                className="flex min-h-12 grow cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap px-1.5 text-xs font-semibold sm:px-3 sm:text-sm lg:px-2"
              >
                {item.label}
                {statuses[item.id] && (
                  <span className="poa-tab-badge" data-tone={statuses[item.id]?.tone}>
                    {statuses[item.id]?.tone !== 'warn' && statuses[item.id]?.text}
                    <span className="sr-only">（{statuses[item.id]?.title}）</span>
                  </span>
                )}
              </button>
            ))}
          </div>
          <div ref={panelScrollRef} className="p-3 sm:p-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:p-6">
            <div id="poa-panel-settings" role="tabpanel" aria-labelledby="poa-tab-settings" tabIndex={0} hidden={activeTab !== 'settings'} className="poa-input-panel space-y-4">
                <p className="poa-form-intro text-xs leading-relaxed">
                入力内容は保存されません。人物情報は各欄の「DBに登録」で保存できます。
              </p>
              <Section id="poa-settings" title="作る書類">
                <RadioGroup label="資料が必要な人" name="subject" options={SUBJECT_OPTIONS} value={form.subject} onChange={form.setSubject} />
                <RadioGroup label="書類" name="documents" options={form.purpose === 'inheritance' ? INHERITANCE_DOCUMENT_OPTIONS : DOCUMENT_OPTIONS} value={form.documents} onChange={form.setDocuments} />
                <details className="poa-output-settings">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold">
                    <span className="shrink-0 whitespace-nowrap">印字・日付の設定</span>
                    <span className="ml-auto min-w-0 truncate text-xs font-normal">{outputSummary}</span>
                    <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </summary>
                  <div className="space-y-3 px-3 pb-3">
                    {!isMessenger && <><RadioGroup
                      label="委任者の住所・生年月日"
                      name="details"
                      options={PRINT_OPTIONS}
                      value={form.printDetails ? 'print' : 'blank'}
                      onChange={(v) => form.setPrintDetails(v === 'print')}
                    />
                    <RadioGroup label="委任者の氏名（個人）" name="name-mode" options={NAME_MODE_OPTIONS} value={form.nameMode} onChange={form.setNameMode} /></>}
                    <RadioGroup label={isMessenger ? '証明日' : form.documents === 'both' ? '委任日（両方の書類に同じ日付）' : withMessenger ? '委任日・証明日（両方の書類に同じ日付）' : '委任日'} name="date" options={DATE_OPTIONS} value={form.dateMode} onChange={form.setDateMode} />
                    {form.dateMode === 'pick' && (
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="date"
                            aria-label={isMessenger ? '証明日' : '委任日'}
                            className={`${inputClass} !w-44`}
                            value={form.dateIso}
                            onChange={(e) => form.setDateIso(e.target.value)}
                          />
                          {form.date && <span className="text-sm text-slate-700 dark:text-slate-200">{form.date}</span>}
                        </div>
                        {!form.date && <p className="text-xs text-amber-700 dark:text-amber-400">日付を選ぶまでは空欄で刷ります。</p>}
                      </div>
                    )}
                  </div>
                </details>
              </Section>

              <NextTabButton tabs={tabs} current="settings" onSelect={selectTab} />
            </div>
            <div id="poa-panel-principals" role="tabpanel" aria-labelledby="poa-tab-principals" tabIndex={0} hidden={activeTab !== 'principals'} className="poa-input-panel space-y-4">
              {form.subject === 'deceased' && (
                <Section
                  title="亡くなった方"
                  action={
                    <div className="flex items-center gap-3">
                      <button type="button" onClick={() => setDeceasedPickerOpen(true)} className={linkButtonClass}>
                        <Database className="w-3.5 h-3.5" /> DBから選ぶ
                      </button>
                      <DirectoryLink tab="deceased" />
                    </div>
                  }
                >
                  <TextField label="氏名" value={form.deceased.name} onChange={(name) => form.updateDeceased({ name })} />
                  <WarekiDateField
                    label="生年月日"
                    value={form.deceased.birthInput}
                    error={form.birthErrors.deceased}
                    onChange={(birthInput) => form.updateDeceased({ birthInput })}
                  />
                  <DeceasedDirectoryRow
                    deceased={form.deceased}
                    principals={form.principals}
                    saving={form.savingDeceased}
                    hasBirthError={Boolean(form.birthErrors.deceased)}
                    message={form.deceasedMessage}
                    onSave={() => void form.saveDeceasedToDirectory()}
                    onUnlink={form.unlinkDeceased}
                  />
                </Section>
              )}

              <Section id="poa-principals" title={PRINCIPALS_TITLE[form.subject]} note={isMessenger ? '入力した委任者名を証明書の本文に記載します。' : form.documents === 'both' ? '委任者1人につき2枚印刷します。' : withMessenger ? '委任者1人につき委任状を1枚、使者証明書は全員分で1枚印刷します。' : '委任者1人につき1枚印刷します。'} action={<DirectoryLink tab="people" />}>
                {form.principals.map((principal, index) => (
                  <div
                    key={principal.id}
                    onFocus={() => revealSheetsOf(index)}
                    onBlur={leaveSlot}
                    className="space-y-3 py-3 [&+&]:border-t [&+&]:border-slate-200 dark:[&+&]:border-slate-700"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{index + 1}人目</span>
                      <div className="flex items-center gap-3">
                        <button id={`poa-pick-${principal.id}`} type="button" onClick={() => setPrincipalPickerTarget(principal.id)} className={linkButtonClass}>
                          <Database className="w-3.5 h-3.5" /> DBから選ぶ
                        </button>
                        {form.principals.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSlot(principal.id)}
                            aria-label={`${index + 1}人目を外す`}
                            className={`flex items-center gap-1 ${touchClass} text-xs text-slate-500 hover:text-red-600`}
                          >
                            <Trash2 className="w-3.5 h-3.5" /> 外す
                          </button>
                        )}
                      </div>
                    </div>
                    {/* 存命の個人・法人は区分が決まっている。相続人は法人の受遺者もいるので選べる */}
                    {!form.forcedKind && (
                      <RadioGroup
                        label="区分"
                        name={`kind-${principal.id}`}
                        options={KIND_OPTIONS}
                        value={principal.kind}
                        onChange={(kind) => form.updatePrincipal(principal.id, { kind })}
                      />
                    )}
                    <TextField label="住所" value={principal.address} onChange={(address) => form.updatePrincipal(principal.id, { address })} />
                    <TextField
                      label={principal.kind === 'corporate' ? '法人名' : '氏名'}
                      value={principal.name}
                      onChange={(name) => form.updatePrincipal(principal.id, { name })}
                    />
                    {principal.kind === 'corporate' ? (
                      <TextField
                        label="代表者（役職と氏名）"
                        value={principal.representative}
                        placeholder="代表取締役 山田太郎"
                        onChange={(representative) => form.updatePrincipal(principal.id, { representative })}
                      />
                    ) : (
                      <WarekiDateField
                        label="生年月日"
                        value={principal.birthInput}
                        error={form.birthErrors[`principal-${principal.id}`]}
                        onChange={(birthInput) => form.updatePrincipal(principal.id, { birthInput })}
                      />
                    )}
                    <PrincipalDirectoryRow
                      principal={principal}
                      saving={form.savingSlotId === principal.id}
                      busy={form.savingSlotId !== null}
                      hasBirthError={Boolean(form.birthErrors[`principal-${principal.id}`])}
                      message={form.directoryMessage?.slotId === principal.id ? form.directoryMessage : null}
                      onSave={() => void form.saveToDirectory(principal.id)}
                      onUnlink={() => form.unlinkRecord(principal.id)}
                    />
                  </div>
                ))}
                {form.directoryMessage?.slotId === null && (
                  <p role="status" className="text-xs text-red-600 dark:text-red-400">{form.directoryMessage.text}</p>
                )}
                {form.slotUndo && (
                  <p role="status" className="flex flex-wrap items-center gap-x-3 rounded-lg bg-slate-100 px-3 py-1 text-xs text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                    {form.slotUndo.slot.name.trim() ? `「${form.slotUndo.slot.name.trim()}」` : `${form.slotUndo.index + 1}人目`}
                    {form.slotUndo.action === 'removed' ? 'を外しました' : 'の入力をDBの内容に入れ替えました'}
                    <button id="poa-slot-undo" type="button" onClick={undoSlot} className="inline-flex min-h-11 items-center gap-1 font-bold underline sm:min-h-8">
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> 元に戻す
                    </button>
                  </p>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <button
                    id="poa-add-principal"
                    type="button"
                    onClick={form.addPrincipal}
                    className={`flex items-center gap-1 ${touchClass} text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline`}
                  >
                    <Plus className="w-4 h-4" /> 委任者を足す
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrincipalPickerTarget('new')}
                    className={`flex items-center gap-1 ${touchClass} text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline`}
                  >
                    <Database className="w-4 h-4" /> DBから選んで足す
                  </button>
                </div>
              </Section>

              <NextTabButton tabs={tabs} current="principals" onSelect={selectTab} />
            </div>
            {!isMessenger && <div id="poa-panel-matters" role="tabpanel" aria-labelledby="poa-tab-matters" tabIndex={0} hidden={activeTab !== 'matters'} className="poa-input-panel space-y-4">
              <Section
                id="poa-matters"
                title="委任事項"
                note={form.purpose === 'inheritance' ? '提出先を選ぶと、そこで要る事項に印が付きます（後から1つずつ付け外しできます）。' : undefined}
                action={
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={form.selectAllMatters}
                      disabled={form.availableMatters.every(({ id }) => form.selection[id]?.checked)}
                      className={linkButtonClass}
                    >
                      すべて選択
                    </button>
                    <button
                      type="button"
                      onClick={form.clearAllMatters}
                      disabled={!form.availableMatters.some(({ id }) => form.selection[id]?.checked)}
                      className={linkButtonClass}
                    >
                      すべて外す
                    </button>
                  </div>
                }
              >
                {/* 選んだ件数は一覧の上に出す。長い文面が並ぶので、下端の注意だけでは選び忘れに気づきにくい */}
                <p role="status" className={`text-xs font-medium ${checkedMatterCount === 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-slate-300'}`}>
                  {checkedMatterCount === 0
                    ? `まだ選んでいません（全${form.availableMatters.length}件）。1つ以上選ぶと印刷できます。`
                    : `${checkedMatterCount}件を選択中（全${form.availableMatters.length}件）`}
                  {extraMatterCount > 0 && `　その他の委任事項 ${extraMatterCount}件`}
                </p>
                {form.masterStatus === 'fallback' && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    委任事項マスタを読み込めなかったため、初期の文面を出しています（定型文への登録はできません）。
                  </p>
                )}
                {form.purpose === 'inheritance' && (
                  <div className="flex flex-wrap gap-2">
                    {MATTER_PRESETS.map((preset) => {
                      const active = form.activePresetIds.includes(preset.id);
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => form.togglePresetById(preset.id)}
                          className="poa-choice min-h-9 cursor-pointer rounded-lg px-2.5 text-xs font-medium"
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                )}
                <ul className="space-y-2">
                  {form.availableMatters.map((matter) => {
                    const state = form.selection[matter.id];
                    const editing = editingMatter === matter.id;
                    const edited = Boolean(state?.text.trim());
                    const registrable = form.masterStatus === 'ok' && Boolean(editedText(matter, form.selection));
                    return (
                      <li key={matter.id} className={`poa-matter-row rounded-lg px-2 text-sm ${state?.checked ? 'is-checked' : ''}`}>
                        <div className="flex items-start gap-2">
                          <label className="flex min-w-0 flex-1 items-start gap-2 py-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={state?.checked ?? false}
                              onChange={(e) => form.updateMatter(matter.id, { checked: e.target.checked })}
                              className="mt-1 accent-emerald-600"
                            />
                            {/* 未選択でも読み比べて選ぶ文なので薄くしすぎない（slate-500 では長文が読みにくかった）。選択済みは行の地色と黒字で分かる */}
                            <span className={state?.checked ? '' : 'text-slate-700 dark:text-slate-300'}>
                              {state?.text.trim() || matter.text}
                              {edited && <span className="ml-1 text-xs text-amber-700 dark:text-amber-400">（直した文面）</span>}
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setEditingMatter(editing ? null : matter.id)}
                            aria-expanded={editing}
                            aria-controls={editing ? `matter-text-${matter.id}` : undefined}
                            aria-label={`${editing ? '文面の編集を閉じる' : '文面を直す'}：${matter.text}`}
                            title={editing ? '閉じる' : '文面を直す'}
                            className="poa-matter-edit flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-semibold"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                            {editing ? '閉じる' : '編集'}
                          </button>
                        </div>
                        {editing && <div className="ml-6 flex flex-wrap gap-3 text-xs">
                          {edited && (
                            <button
                              type="button"
                              onClick={() => form.updateMatter(matter.id, { text: '' })}
                              className={`${touchClass} text-slate-500 hover:underline`}
                            >
                              ひな形に戻す
                            </button>
                          )}
                          {registrable && (
                            <button
                              type="button"
                              disabled={form.registering}
                              onClick={() => {
                                if (window.confirm(REGISTER_CONFIRM)) void form.registerEditedMatter(matter.id);
                              }}
                              className={`${touchClass} text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50`}
                            >
                              この文面を定型文に登録
                            </button>
                          )}
                        </div>}
                        {editing && (
                          <textarea
                            id={`matter-text-${matter.id}`}
                            aria-label="委任事項の文面"
                            className={`${inputClass} ml-6 mt-1 w-[calc(100%-1.5rem)]`}
                            rows={3}
                            value={state?.text || matter.text}
                            onChange={(e) =>
                              form.updateMatter(matter.id, { text: e.target.value === matter.text ? '' : e.target.value })
                            }
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
                <label className="block space-y-1">
                  <span className="poa-field-label text-xs font-medium text-slate-600 dark:text-slate-300">その他の委任事項（1行に1つ）</span>
                  <textarea
                    className={inputClass}
                    rows={3}
                    value={form.extraMatters}
                    onChange={(e) => form.setExtraMatters(e.target.value)}
                  />
                </label>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {form.masterStatus === 'ok' && splitExtraMatters(form.extraMatters).length > 0 && (
                    <button
                      type="button"
                      disabled={form.registering}
                      onClick={() => {
                        if (window.confirm(REGISTER_CONFIRM)) void form.registerExtraMatters();
                      }}
                      className={`${touchClass} font-medium text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50`}
                    >
                      この文面を定型文に登録
                    </button>
                  )}
                  <Link to="/matters" target="_blank" rel="noopener" className={`inline-flex items-center gap-1 ${touchClass} text-slate-500 hover:underline`}>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> 定型文の並び替え・削除は委任事項マスタで
                  </Link>
                </div>
                {form.registerMessage && (
                  <p
                    role="status"
                    className={`text-xs ${form.registerMessage.kind === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}
                  >
                    {form.registerMessage.text}
                  </p>
                )}
              </Section>

              <NextTabButton tabs={tabs} current="matters" onSelect={selectTab} />
            </div>}
            <div id="poa-panel-agent" role="tabpanel" aria-labelledby="poa-tab-agent" tabIndex={0} hidden={activeTab !== 'agent'} className="poa-input-panel space-y-4">
              <Section id="poa-agent" title={isMessenger ? '証明者（見出しの会社）' : '受任者（見出しの会社）'}>
                <dl className="text-sm grid grid-cols-[5rem_1fr] gap-y-1">
                  <dt className="text-slate-500">法人名</dt>
                  <dd>{company.name}</dd>
                  <dt className="text-slate-500">所在地</dt>
                  <dd>{company.address || <span className="text-slate-400">未登録</span>}</dd>
                  <dt className="text-slate-500">代表者</dt>
                  <dd>{company.representative || <span className="text-amber-700 dark:text-amber-400">未登録</span>}</dd>
                </dl>
                {!company.representative && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    代表者は社員台帳の会社一覧で登録します（
                    <a href={COMPANY_DIRECTORY_URL} target="_blank" rel="noopener" className="underline">
                      会社一覧を開く
                    </a>
                    ）。登録してこの画面に戻ると反映されます（入力中の内容はそのまま）。
                  </p>
                )}
              </Section>

              {hasStaff && (
                <Section id="poa-staff" title={`${staffRole}（社員台帳から）`}>
                  <StaffCombobox
                    label={staffRole}
                    currentId={form.subAgent?.staffId ?? null}
                    currentName={form.subAgent?.name ?? null}
                    onPick={(person) => void form.pickSubAgent(person)}
                    clearLabel={`${staffRole}を外す`}
                  />
                  {!withMessenger && form.subAgent && (
                    <>
                      {form.subAgent.status === 'loading' && <p className="text-xs text-slate-500">住所・生年月日を読み込み中…</p>}
                      {form.subAgent.status === 'missing' && (
                        <p className="text-xs text-amber-700 dark:text-amber-400">台帳から住所・生年月日を読めませんでした。必要なら手で入れてください。</p>
                      )}
                      <TextField label="住所" value={form.subAgent.address} onChange={(address) => form.updateSubAgent({ address })} />
                      <WarekiDateField
                        label="生年月日"
                        value={form.subAgent.birthInput}
                        error={form.birthErrors.subAgent}
                        onChange={(birthInput) => form.updateSubAgent({ birthInput })}
                      />
                      <p className="text-xs text-slate-500 dark:text-slate-400">ここで直しても社員台帳は変わりません。</p>
                    </>
                  )}
                </Section>
              )}

              <NextTabButton tabs={tabs} current="agent" onSelect={selectTab} onPrint={handlePrint} />
            </div>
          </div>
        </div>

        <PreviewPane
          sheets={form.sheets}
          onBackToForm={() => jumpTo(document.getElementById(`poa-panel-${activeTab}`))}
        />
      </div>

      {principalPickerTarget !== null && (
        <PrincipalPickerDialog
          title={principalPickerTarget === 'new' ? '委任者DBから選んで足す' : '委任者DBから選ぶ'}
          kind={form.forcedKind}
          linkedIds={form.principals.flatMap((p) => (p.record && p.id !== principalPickerTarget ? [p.record.id] : []))}
          linkedLabel="入力済み"
          onClose={() => setPrincipalPickerTarget(null)}
          onPick={(record) => {
            form.pickPrincipal(principalPickerTarget, record);
            setPrincipalPickerTarget(null);
          }}
        />
      )}

      {deceasedPickerOpen && (
        <DeceasedPickerDialog
          onClose={() => setDeceasedPickerOpen(false)}
          onPick={(record) => {
            form.pickDeceased(record);
            setDeceasedPickerOpen(false);
          }}
        />
      )}

      {form.heirPrompt && (
        <DialogOverlay labelledBy="heir-prompt-title" role="alertdialog" onClose={form.dismissHeirs}>
          <div className="space-y-3">
            <h3 id="heir-prompt-title" className="text-lg font-bold text-slate-800 dark:text-slate-100">相続人も入れますか</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {form.heirPrompt.deceasedName}様の相続人（委任者）{form.heirPrompt.heirs.length}人も、まとめて委任者に入れますか。
            </p>
            <ul className="text-sm list-disc pl-5 text-slate-700 dark:text-slate-200">
              {form.heirPrompt.heirs.map((heir) => (
                <li key={heir.id}>
                  {heir.name}
                  {heir.kind === 'corporate' && <span className="ml-1 text-xs text-slate-500">法人</span>}
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-500 dark:text-slate-400">空いている欄から埋め、足りなければ欄を足します。もう入っている人は入れません。</p>
            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={form.dismissHeirs}
                className={dialogCancelButtonClass}
              >
                被相続人だけ
              </button>
              <button
                type="button"
                autoFocus
                onClick={form.acceptHeirs}
                className={dialogPrimaryButtonClass}
              >
                まとめて入れる
              </button>
            </div>
          </div>
        </DialogOverlay>
      )}

    </div>
  );
};

/** タブの下端の「次へ」。最後のタブでは「印刷・PDFへ」になる */
const NextTabButton = ({
  tabs,
  current,
  onSelect,
  onPrint,
}: {
  tabs: { id: InputTab; label: string }[];
  current: InputTab;
  onSelect: (tab: InputTab) => void;
  /** 最後のタブだけ: 次のタブの代わりに印刷へ進む */
  onPrint?: () => void;
}) => {
  const next = nextTab(tabs, current);
  if (!next) {
    if (!onPrint) return null;
    return (
      <div className="flex justify-end">
        <button type="button" onClick={onPrint} className="poa-primary flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm font-bold">
          <Printer className="h-4 w-4" aria-hidden="true" />
          印刷・PDFへ
        </button>
      </div>
    );
  }
  return (
    <div className="flex justify-end">
      <button
        type="button"
        onClick={() => {
          onSelect(next.id);
          document.getElementById(`poa-tab-${next.id}`)?.focus({ preventScroll: true });
        }}
        className="poa-secondary poa-next flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-4 text-sm font-semibold"
      >
        次へ：{next.label}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
};

const messageClass = (kind: DirectoryMessage['kind']) =>
  `text-xs ${kind === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`;

/**
 * 被相続人の欄の下：被相続人DBとのつながりと、登録・更新のボタン。
 * DBの内容と同じでも、まだ相続人としてつながっていない委任者がいれば「つなぐ」を出す。
 */
const DeceasedDirectoryRow = ({
  deceased,
  principals,
  saving,
  hasBirthError,
  message,
  onSave,
  onUnlink,
}: {
  deceased: DeceasedForm;
  principals: PrincipalForm[];
  saving: boolean;
  hasBirthError: boolean;
  message: { kind: DirectoryMessage['kind']; text: string } | null;
  onSave: () => void;
  onUnlink: () => void;
}) => {
  const { record } = deceased;
  const differs = record ? deceasedDiffersFromRecord(deceased, record) : false;
  const unlinkedHeirs = record
    ? principals.filter((p) => p.record && !record.heirs.some((heir) => heir.id === p.record?.id)).length
    : 0;
  const nameMissing = !deceased.name.trim();
  const label = !record ? '被相続人DBに登録' : differs ? 'DBの登録内容を更新' : `委任者${unlinkedHeirs}人を相続人としてつなぐ`;
  return (
    <div className="pt-1 space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {record && (
          <span className="text-slate-500 dark:text-slate-400">
            被相続人DB: {record.name}
            {differs && <span className="ml-1 text-amber-700 dark:text-amber-400">（この画面で直しています）</span>}
            <button type="button" onClick={onUnlink} className={`ml-2 ${touchClass} underline hover:text-slate-700 dark:hover:text-slate-200`}>
              つながりを外す
            </button>
          </span>
        )}
        {(!record || differs || unlinkedHeirs > 0) && (
          <button
            type="button"
            onClick={onSave}
            disabled={nameMissing || hasBirthError || saving}
            title={nameMissing ? '氏名を入れると登録できます' : hasBirthError ? '生年月日の誤りを直してください' : undefined}
            className={linkButtonClass}
          >
            <Database className="w-3.5 h-3.5" />
            {saving ? '保存中…' : label}
          </button>
        )}
      </div>
      {message && <p role="status" className={messageClass(message.kind)}>{message.text}</p>}
    </div>
  );
};

/** 委任者の欄の下：委任者DBとのつながりと、登録・更新のボタン */
const PrincipalDirectoryRow = ({
  principal,
  saving,
  busy,
  hasBirthError,
  message,
  onSave,
  onUnlink,
}: {
  principal: PrincipalForm;
  saving: boolean;
  busy: boolean;
  hasBirthError: boolean;
  message: DirectoryMessage | null;
  onSave: () => void;
  onUnlink: () => void;
}) => {
  const { record } = principal;
  const differs = record ? slotDiffersFromRecord(principal, record) : false;
  const nameMissing = !principal.name.trim();
  return (
    <div className="pt-1 space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {record && (
          <span className="text-slate-500 dark:text-slate-400">
            委任者DB: {record.name}
            {differs && <span className="ml-1 text-amber-700 dark:text-amber-400">（この画面で直しています）</span>}
            <button type="button" onClick={onUnlink} className={`ml-2 ${touchClass} underline hover:text-slate-700 dark:hover:text-slate-200`}>
              つながりを外す
            </button>
          </span>
        )}
        {(!record || differs) && (
          <button
            type="button"
            onClick={onSave}
            disabled={nameMissing || hasBirthError || busy}
            title={nameMissing ? '氏名を入れると登録できます' : hasBirthError ? '生年月日の誤りを直してください' : undefined}
            className={linkButtonClass}
          >
            <Database className="w-3.5 h-3.5" />
            {saving ? '保存中…' : record ? 'DBの登録内容を更新' : '委任者DBに登録'}
          </button>
        )}
      </div>
      {message && <p role="status" className={messageClass(message.kind)}>{message.text}</p>}
    </div>
  );
};
