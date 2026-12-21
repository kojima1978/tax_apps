import { memo, startTransition, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Navigation } from '@/components/Navigation';
import { MIRRORED_FIELDS, hasAnyInput, useFormData } from '@/hooks/useFormData';
import { useHeightVar } from '@/hooks/useHeightVar';
import { PrintRenderContext } from '@/components/ui/GridForm';
import { NUMBERED_PRINT_BOTTOM_MARGIN_MM, NUMBERED_PRINT_PAGE_HEIGHT_MM } from '@/components/ui/formGeometry';
import { IntakeMarksContext } from '@/features/intake/IntakeMarksContext';
import { IntakeReviewPanel } from '@/features/intake/IntakeReviewPanel';
import { readIntakeMarks } from '@/lib/intake';
import { Table1_1Grid as Table1_1 } from '@/components/tables/Table1_1Grid';
import { Table1_2 } from '@/components/tables/table1-2';
import { Table2, printTablesForJudgment } from '@/components/tables/table2';
import { Table3 } from '@/components/tables/table3';
import { Table4_1, Table4_2 } from '@/components/tables/table4';
import { Table5 } from '@/components/tables/table5';
import { Table6 } from '@/components/tables/table6';
import { Table7_1, Table7_2, Table7_3 } from '@/components/tables/table7';
import { IndustryAdminPage } from '@/features/industryAdmin/IndustryAdminPage';
import { CasesPage } from '@/features/cases/CasesPage';
import { CompanyPage } from '@/features/cases/CompanyPage';
import { groupKeyOfCaseId } from '@/features/cases/caseGroups';
import { ADMIN_HASH, CASES_HASH, FORM_HASH, HELP_HASH, companyHash, resolveRoute } from '@/features/cases/screen';
import { HelpPage } from '@/features/help/HelpPage';
import { useCases } from '@/features/cases/useCases';
import { formHeaderTitle, saveStatusLabel } from '@/features/cases/caseLabels';
import type { TableId, TableProps } from '@/types/form';
import { NAV_TABS, SUMMARY_TAB_ID, TABS } from '@/data/constants';
import { PrerequisitesChip, PrerequisitesDialog } from '@/components/PrerequisitesDialog';
import { CalculationWorksheet } from '@/components/CalculationWorksheet';
import { ClientSummaryPage } from '@/components/ClientSummaryPage';
import { RequiredFieldNavigator } from '@/components/RequiredFieldNavigator';
import { ConsistencyChecker } from '@/components/ConsistencyChecker';
import { IndustryYearNotice } from '@/components/IndustryYearNotice';
import { ShortcutHelp } from '@/components/ShortcutHelp';
import { focusAndFlash } from '@/lib/focusField';

const TABLE_COMPONENTS: Record<TableId, React.ComponentType<TableProps>> = {
  table1_1: Table1_1,
  table1_2: Table1_2,
  table2: Table2,
  table3: Table3,
  table4: Table4_2,   // 旧table4 IDのフォールバック（タブには出さない）
  table4_1: Table4_1,
  table4_2: Table4_2,
  table5: Table5,
  table6: Table6,
  table7: Table7_2,   // 旧table7 IDのフォールバック（タブには出さない）
  table7_1: Table7_1,
  table7_2: Table7_2,
  table7_3: Table7_3,
  table8: Table7_3,   // 旧table8 IDのフォールバック（第7表の3のデータバケット）
};

// 自前で複数ページ（.gov-page）を描画するタブ（外側で .gov-page ラップしない）
const SELF_PAGING = new Set<TableId>(['table5', 'table1_1']);

// 表示のみ分割し、データは共通バケットに保存する（第4表→table4、第7表の1/2→table7、第7表の3→table8）
const DATA_BUCKET: Partial<Record<TableId, TableId>> = {
  table4_1: 'table4', table4_2: 'table4',
  table7_1: 'table7', table7_2: 'table7', table7_3: 'table8',
};

type PrintTarget = 'current' | 'all';

// 選択画面を開いた時点で印刷用DOMを準備し、印刷ボタンでは表示だけを切り替える。
// 入力データ・選択が同じなら、印刷開始時に全表のReact描画を繰り返さない。
const PrintTables = memo(function PrintTables({ selection, ...props }: TableProps & { selection: Record<TableId, boolean> }) {
  return TABS.filter((tab) => selection[tab.id]).map((tab) => {
    const TableComp = TABLE_COMPONENTS[tab.id];
    return SELF_PAGING.has(tab.id) ? (
      <TableComp key={tab.id} {...props} />
    ) : (
      <div key={tab.id} className="gov-page gov-page--exact"><TableComp {...props} /></div>
    );
  });
});

// 「?」のような文字キーのショートカットは、入力中の文字を奪わないよう入力欄の外でだけ効かせる
const isTypingTarget = (target: EventTarget | null) => (
  target instanceof HTMLElement
  && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
);

export default function App() {
  const [activeTab, setActiveTab] = useState<TableId>('table1_1');
  const [summaryOpen, setSummaryOpen] = useState(false);
  // サマリーの中で「計算過程（別紙）」へ切り替えているか（サマリーを開き直したら本体から）
  const [worksheetOpen, setWorksheetOpen] = useState(false);
  const [printTarget, setPrintTarget] = useState<PrintTarget | null>(null);
  const { formData, savedAt, getField, updateField, confirmIntake, resetAll, exportJson, importJson, replaceAll, rolloverToNextYear } = useFormData();
  const importRef = useRef<HTMLInputElement>(null);
  const topbarRef = useRef<HTMLDivElement>(null);
  // 帳票の操作帯は上端に貼り付いている。その下へ重ねる帯（サマリー）のために高さを渡す
  useHeightVar(topbarRef, '--app-topbar-height');
  const printRequestedRef = useRef(false);
  const printAll = printTarget === 'all';
  const [printDialogOpen, setPrintDialogOpen] = useState(false);
  const [printPrepared, setPrintPrepared] = useState(false);
  const [prereqOpen, setPrereqOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // 帳票・会社一覧・年度一覧・業種目データ管理・使い方の切り替え（判定は features/cases/screen.ts）。
  const [route, setRoute] = useState(() => resolveRoute(window.location.hash));
  const screen = route.screen;
  // 使い方を開く前にいた画面。#help で再読み込みしたときは分からないので会社一覧へ戻す
  const helpReturnRef = useRef<string>(CASES_HASH);
  const openHelp = useCallback(() => {
    helpReturnRef.current = window.location.hash === '' ? CASES_HASH : window.location.hash;
    window.location.hash = HELP_HASH;
  }, []);
  const [printSelection, setPrintSelection] = useState<Record<TableId, boolean>>(
    () => Object.fromEntries(TABS.map((t) => [t.id, true])) as Record<TableId, boolean>,
  );
  // お客様サマリーは様式ではないので、全表印刷では既定で外し、選びたいときだけ足す
  const [printSummary, setPrintSummary] = useState(false);
  const [printWorksheet, setPrintWorksheet] = useState(false);
  const [printPageNumbers, setPrintPageNumbers] = useState(false);
  // 自動転記欄から入力元へ飛ぶ前にいた場所（「戻る」用）
  const [jumpOrigin, setJumpOrigin] = useState<{ tab: TableId; fieldName: string | null } | null>(null);

  // 案件に入れていない入力を捨てる前の確認。JSON読込・リセットと同じく、破棄の前に書き出す
  const confirmDiscardDraft = useCallback(() => {
    if (!hasAnyInput(formData)) return true;
    const message = [
      'この端末にだけ残っている入力を破棄して案件を切り替えます。',
      '',
      '破棄する前に現在のデータをJSONファイルとして自動保存します。よろしいですか？',
    ].join('\n');
    if (!window.confirm(message)) return false;
    exportJson();
    return true;
  }, [exportJson, formData]);

  const caseStore = useCases({ formData, getField, replaceAll, confirmDiscard: confirmDiscardDraft });

  // 翌年度更新は前年分を案件として残し、順送りした内容の案件へ移る。案件に紐づいていないとき
  // （自動作成が届いていないとき）だけ従来どおりその場で書き換える ── 残す先が無いので、
  // JSONで手元に控えるしかない。
  const startNextYear = useCallback(() => {
    rolloverToNextYear(
      caseStore.currentId === null
        ? undefined
        : (next) => { void caseStore.createNextYear(next); },
    );
  }, [caseStore, rolloverToNextYear]);

  // 表に（UI状態 _* と他表からの転記先を除く）入力値があるか。第4表の1／2は共通バケット table4 を参照する
  const hasData = useCallback(
    (tab: TableId) => {
      const bucket = DATA_BUCKET[tab] ?? tab;
      const mirrored = MIRRORED_FIELDS[bucket];
      return Object.entries(formData[bucket]).some(
        ([k, v]) => !k.startsWith('_') && !mirrored?.has(k) && String(v).trim() !== '',
      );
    },
    [formData],
  );
  // 第2表の判定で記載対象になる表（タブのバッジと印刷ダイアログの初期選択で共用）
  const judgment = useMemo(() => printTablesForJudgment(getField), [getField]);
  const judgmentTargets = useMemo(() => new Set<TableId>(judgment.tables), [judgment]);
  const isJudgmentTarget = useCallback((tab: TableId) => judgmentTargets.has(tab), [judgmentTargets]);

  // extras は様式ではない出力（お客様サマリーと計算過程の別紙）をまとめて選ぶかどうか
  const setAllSelection = (fn: (tab: TableId) => boolean, extras: boolean) => {
    setPrintSelection(Object.fromEntries(TABS.map((t) => [t.id, fn(t.id)])) as Record<TableId, boolean>);
    setPrintSummary(extras);
    setPrintWorksheet(extras);
  };
  const hasPrintSelection = TABS.some((t) => printSelection[t.id]) || printSummary || printWorksheet;

  // 表へ移動し、指定の欄（name属性）をフォーカス＋一瞬ハイライトする
  const goToField = useCallback((tab: TableId, fieldName: string | null) => {
    setSummaryOpen(false);
    setActiveTab(tab);
    if (!fieldName) return;
    // 表の描画後に探す。requestAnimationFrame は非表示タブで止まるので setTimeout を使う
    window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[name="${fieldName}"]`);
      if (el) focusAndFlash(el);
    }, 0);
  }, []);

  // 表を切り替える（タブ列とキーボードショートカットで共用）。切り替えたら移動履歴は捨てる
  const goToTab = useCallback((tab: TableId) => {
    setSummaryOpen(false);
    setJumpOrigin(null);
    setActiveTab(tab);
  }, []);

  // タブ列は様式ではないサマリーを先頭に含むので、IDで振り分ける
  const goToNav = useCallback((id: string) => {
    if (id !== SUMMARY_TAB_ID) {
      goToTab(id as TableId);
      return;
    }
    setJumpOrigin(null);
    setWorksheetOpen(false);
    setSummaryOpen(true);
  }, [goToTab]);

  // 自動転記欄クリック時に入力元の表へ移動する。戻れるように移動元を覚えておく
  const handleJump = useCallback((target: { tab: TableId; field: string }) => {
    const active = document.activeElement;
    setJumpOrigin({
      tab: activeTab,
      fieldName: active instanceof HTMLElement ? active.getAttribute('name') : null,
    });
    goToField(target.tab, `${DATA_BUCKET[target.tab] ?? target.tab}.${target.field}`);
  }, [activeTab, goToField]);

  // 移動元へ戻る（戻ったら履歴は消す。1段だけで足りる想定）
  const handleJumpBack = useCallback(() => {
    setJumpOrigin((origin) => {
      if (origin) goToField(origin.tab, origin.fieldName);
      return null;
    });
  }, [goToField]);

  const tableProps: TableProps = { getField, updateField, onTabChange: setActiveTab, onJump: handleJump };
  const ActiveTable = TABLE_COMPONENTS[activeTab];

  useEffect(() => {
    const syncRoute = () => setRoute(resolveRoute(window.location.hash));
    window.addEventListener('hashchange', syncRoute);
    return () => window.removeEventListener('hashchange', syncRoute);
  }, []);

  // 帳票から一覧へ戻る先。開いている案件があればその会社の年分の一覧、無ければ会社の一覧。
  // 案件の印は一覧を辿って決める（案件だけを見て作った印は実在の塊と一致しないことがある）。
  const listHash = useMemo(() => {
    if (caseStore.currentId === null) return CASES_HASH;
    const key = groupKeyOfCaseId(caseStore.cases, caseStore.currentId);
    return key === null ? CASES_HASH : companyHash(key);
  }, [caseStore.cases, caseStore.currentId]);

  const finishPrint = useCallback(() => {
    printRequestedRef.current = false;
    setPrintTarget(null);
  }, []);

  const requestPrint = useCallback((target: PrintTarget) => {
    if (printRequestedRef.current) return;
    printRequestedRef.current = true;
    setPrintTarget(target);
  }, []);

  // 全表印刷：選択ダイアログを開く（第2表の判定結果に応じた記載対象の表を初期チェック）
  const openPrintDialog = useCallback(() => {
    setAllSelection((tab) => judgmentTargets.has(tab), false);
    setPrintDialogOpen(true);
  }, [judgmentTargets]);
  const confirmPrintSelected = useCallback(() => {
    if (!hasPrintSelection) return;
    setPrintDialogOpen(false);
    requestPrint('all');
  }, [hasPrintSelection, requestPrint]);

  useEffect(() => {
    if (!printDialogOpen) {
      setPrintPrepared(false);
      return;
    }
    // 選択画面の表示を優先し、重い全表の準備は操作を妨げない更新として行う。
    const timer = window.setTimeout(() => startTransition(() => setPrintPrepared(true)), 0);
    return () => window.clearTimeout(timer);
  }, [printDialogOpen]);

  // 画面操作のショートカット。様式そのものには触れないので印刷結果は変わらない
  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    // 日本語入力の変換中は横取りしない（変換の確定・候補選択を奪ってしまうため）
    if (event.isComposing) return;
    // 帳票以外の画面（案件一覧・業種目データ管理）では帳票の操作を効かせない
    if (screen !== 'form') return;
    // ダイアログを開いている間と印刷準備中は、背後の表が勝手に動かないよう止める
    if (printDialogOpen || prereqOpen || printTarget !== null) return;

    const ctrl = event.ctrlKey || event.metaKey;
    if (ctrl && event.key === 's') {
      event.preventDefault();
      exportJson();
      return;
    }
    // 印刷はブラウザ既定に任せず必ずアプリの印刷経路へ流す。
    // 既定のままだと入力欄や転記マーク（✎）が出たまま刷られ、様式の見た目が変わってしまう
    if (ctrl && event.key === 'p') {
      event.preventDefault();
      requestPrint('current');
      return;
    }
    if (ctrl && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      const current = summaryOpen ? SUMMARY_TAB_ID : activeTab;
      const next = NAV_TABS[NAV_TABS.findIndex((t) => t.id === current) + (event.key === 'ArrowLeft' ? -1 : 1)];
      if (!next) return;
      event.preventDefault();  // 入力欄の中では単語単位の移動が既定なので打ち消す
      goToNav(next.id);
      return;
    }
    // 「?」は入力できる文字なので、入力欄の外で押されたときだけ一覧の開閉に使う
    if (event.key === '?' && !ctrl && !isTypingTarget(event.target)) {
      event.preventDefault();
      setShortcutsOpen((open) => !open);
    }
  }, [activeTab, exportJson, goToNav, prereqOpen, printDialogOpen, printTarget, requestPrint, screen, summaryOpen]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  useEffect(() => {
    if (!printTarget) return;

    let cancelled = false;
    let fallbackTimer: number | undefined;

    const waitForNextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const waitForPrintReady = async () => {
      await waitForNextFrame();
      await waitForNextFrame();
      await document.fonts?.ready.catch(() => undefined);

      if (cancelled) return;

      const onAfterPrint = () => {
        if (fallbackTimer !== undefined) window.clearTimeout(fallbackTimer);
        finishPrint();
      };

      window.addEventListener('afterprint', onAfterPrint, { once: true });
      window.print();
      fallbackTimer = window.setTimeout(finishPrint, 1000);
    };

    void waitForPrintReady();

    return () => {
      cancelled = true;
      if (fallbackTimer !== undefined) window.clearTimeout(fallbackTimer);
    };
  }, [finishPrint, printTarget]);

  // 外部ツールが入れた欄の控え。表の中で欄ごとに引くので、入力のたびに作り直さない
  const intakeMarks = useMemo(() => readIntakeMarks(formData), [formData]);

  const handleImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) importJson(file);
    event.target.value = '';
  };

  // 帳票の入力状態は残したまま画面だけ差し替える（フックはすべて上で呼び終えている）。
  if (screen === 'admin') {
    // 入口は会社の一覧（トップ）だけなので、戻り先もそこの1つ。帳票・年分の一覧には置かない
    // ―― 業種目マスタは会社に紐づかないもので、入力中にやる作業ではない。
    return (
      <IndustryAdminPage
        backLabel="← 会社の一覧に戻る"
        onClose={() => { window.location.hash = CASES_HASH; }}
      />
    );
  }

  if (screen === 'help') {
    const back = resolveRoute(helpReturnRef.current).screen;
    return (
      <HelpPage
        backLabel={back === 'form' ? '← 帳票に戻る' : back === 'company' ? '← 年分の一覧に戻る' : '← 会社の一覧に戻る'}
        onClose={() => { window.location.hash = helpReturnRef.current; }}
      />
    );
  }

  if (route.screen === 'company') {
    return (
      <CompanyPage
        store={caseStore}
        groupKey={route.groupKey}
        onBack={() => { window.location.hash = CASES_HASH; }}
        onEnterForm={() => { window.location.hash = FORM_HASH; }}
        onOpenHelp={openHelp}
      />
    );
  }

  if (screen === 'cases') {
    return (
      <CasesPage
        store={caseStore}
        hasInput={hasAnyInput(formData)}
        onEnterForm={() => { window.location.hash = FORM_HASH; }}
        onOpenCompany={(groupKey) => { window.location.hash = companyHash(groupKey); }}
        onOpenAdmin={() => { window.location.hash = ADMIN_HASH; }}
        onOpenHelp={openHelp}
      />
    );
  }

  // 見出しに出す案件名。様式の欄から作るので、会社名・課税時期を打った先から変わる。
  const headerTitle = formHeaderTitle(caseStore.currentId, getField);

  return (
    <IntakeMarksContext.Provider value={intakeMarks}>
    <PrintRenderContext.Provider value={printTarget !== null}>
    {printPageNumbers && <style media="print">{`
      .app-main .gov-page {
        height: ${NUMBERED_PRINT_PAGE_HEIGHT_MM}mm;
      }
      .gov-page .gf-exact {
        transform: scale(var(--numbered-print-fit));
      }
      /* 下端16mmをフッターに割り当て、番号の下に10mmを空ける。 */
      @page {
        margin-bottom: ${NUMBERED_PRINT_BOTTOM_MARGIN_MM}mm;
        @bottom-center {
          content: counter(page) " / " counter(pages);
          height: 4mm;
          margin: 2mm 0 10mm;
          vertical-align: middle;
          font: 9pt sans-serif;
          color: #334155;
        }
      }
      @page summary {
        margin-bottom: ${NUMBERED_PRINT_BOTTOM_MARGIN_MM}mm;
      }
    `}</style>}
    <div className="app-root" style={{ fontFamily: '"Noto Sans JP", sans-serif' }}>
      <header className="no-print app-header">
        <button
          type="button"
          className="app-tool-btn app-back-btn"
          onClick={() => { window.location.hash = listHash; }}
          title={listHash === CASES_HASH
            ? '会社の一覧に戻ります（入力は自動で保存されます）'
            : 'この会社の年分の一覧に戻ります（入力は自動で保存されます）'}
        >
          ← 一覧
        </button>
        {/* 見出しの位置はアプリ名ではなく案件名。押せない案件チップを別に置くのはやめた */}
        <div
          className="app-header-title"
          title={caseStore.currentId === null
            ? 'まだ案件に入っていません（入力を続けると自動で案件になります）'
            : `いま入力を書き戻している案件です：${headerTitle}`}
        >
          {headerTitle}
        </div>
        <div className="app-header-right">
          <span className="app-autosave" aria-live="polite">
            {saveStatusLabel(caseStore.currentId !== null, caseStore.status, caseStore.savedAt, savedAt)}
          </span>
          {/* ぶつかっている間は自動保存を止めてあるので、直す口を保存表示の隣に出す。 */}
          {caseStore.status === 'conflict' && (
            <button
              type="button"
              className="app-tool-btn"
              onClick={() => void caseStore.reloadCurrent()}
              title="別の端末がこの案件を更新したため保存を止めています。サーバの内容で開き直します（この画面のまだ保存できていない入力は失われます）"
            >
              読み直す
            </button>
          )}
        </div>
      </header>

      <div className="no-print mobile-hint">
        横スクロールまたはピンチで拡大縮小できます。
      </div>

      <div className="no-print app-topbar" ref={topbarRef}>
        {/*
          左＝操作、右＝状態。状態（前提条件・必須未入力・確認事項・業種目）は以前ヘッダの右端と
          ここの右端に割れていて、引っかかりを2箇所見に行く必要があった。操作の左端は「← 一覧」・
          タブ列と同じ位置に揃える（右寄せだったのは広い画面だけで、800px以下では元から左寄せ）。
        */}
        <div className="app-toolbar" aria-label="帳票操作">
          <div className="app-toolbar-actions">
          {([
            { label: '保存 (JSON)', onClick: exportJson, title: 'Ctrl+S' },
            { label: '読込 (JSON)', onClick: () => importRef.current?.click() },
            { label: '翌年度更新', onClick: startNextYear, title: '直前期の数値を直前々期へ順送りした翌事業年度の案件を作って移ります（前年分は案件として残ります）' },
            { label: '全表印刷', onClick: openPrintDialog },
            { label: '現在の表を印刷', onClick: () => requestPrint('current'), title: 'Ctrl+P' },
            { label: '全データリセット', onClick: resetAll, danger: true },
          ] as const).map((tool) => (
            <button
              key={tool.label}
              type="button"
              onClick={tool.onClick}
              className={`app-tool-btn${'danger' in tool && tool.danger ? ' app-tool-btn-danger' : ''}`}
              title={'title' in tool ? tool.title : undefined}
            >
              {tool.label}
            </button>
          ))}
          <label className="print-page-number-option">
            <input type="checkbox" checked={printPageNumbers} onChange={(event) => setPrintPageNumbers(event.target.checked)} />
            ページ番号を付ける
          </label>
          {!summaryOpen && jumpOrigin && (
            <button
              type="button"
              className="app-tool-btn app-tool-btn-back"
              onClick={handleJumpBack}
              title="自動転記欄から入力元へ移動する前の位置に戻ります"
            >
              ◂ {TABS.find((t) => t.id === jumpOrigin.tab)?.label ?? '前の表'}へ戻る
            </button>
          )}
          {/* ヘッダから降ろした。毎日押すものではないうえ ? キーでも開くので、上段は案件と保存の表示に空ける */}
          <button
            type="button"
            className="app-tool-btn"
            onClick={() => setShortcutsOpen(true)}
            title="キーボードショートカットの一覧を表示します（? キー）"
          >
            ショートカット
          </button>
          {/* 同じタブで開く（別タブだと帳票が2つ立ち、同じ案件を自動保存し合ってぶつかる）。戻ると帳票へ */}
          <button
            type="button"
            className="app-tool-btn"
            onClick={openHelp}
            title="このアプリの使い方を表示します（入力は自動で保存されます）"
          >
            使い方
          </button>
          <input id="app-import-json" name="app.importJson" ref={importRef} type="file" accept=".json" onChange={handleImport} style={{ display: 'none' }} />
          </div>

          <div className="app-toolbar-status">
            {/* 前提条件はヘッダから降ろした。押すと様式全体の前提（相続税・贈与税ベース等）を変える */}
            <PrerequisitesChip getField={getField} onClick={() => setPrereqOpen(true)} />
            {!summaryOpen && <RequiredFieldNavigator watch={`${activeTab}:${printTarget ?? ''}:${JSON.stringify(formData)}`} />}
            {!summaryOpen && <ConsistencyChecker getField={getField} onJump={(tab, field) => handleJump({ tab, field })} />}
            {!summaryOpen && <IntakeReviewPanel formData={formData} onGo={goToField} onConfirm={confirmIntake} />}
            {!summaryOpen && (
              <IndustryYearNotice
                getField={getField}
                updateField={updateField}
                onJump={(tab, field) => handleJump({ tab, field })}
              />
            )}
          </div>
        </div>
      </div>


      <div className="app-shell">
        {/*
          表の切替は左の一覧に一本化する（上の帯に残すのは操作だけ）。様式ではないサマリーも
          並びの先頭に入れてあるので、サマリーを開いている間も同じ一覧から帳票へ戻れる。
        */}
        <Navigation
          activeId={summaryOpen ? SUMMARY_TAB_ID : activeTab}
          onSelect={goToNav}
          hasData={hasData}
          isJudgmentTarget={isJudgmentTarget}
        />
        <main className="app-main">
          {summaryOpen && !printAll && worksheetOpen ? (
            <CalculationWorksheet
              getField={getField}
              onBack={() => setWorksheetOpen(false)}
              onPrint={() => requestPrint('current')}
            />
          ) : summaryOpen && !printAll ? (
            <ClientSummaryPage
              getField={getField}
              updateField={updateField}
              onBack={() => setSummaryOpen(false)}
              onPrint={() => requestPrint('current')}
              onOpenWorksheet={() => {
                setWorksheetOpen(true);
                window.scrollTo(0, 0);
              }}
            />
          ) : printAll ? (
            <>
            {printSummary && (
              <ClientSummaryPage
                getField={getField}
                updateField={updateField}
                onBack={() => setSummaryOpen(false)}
                onPrint={() => requestPrint('current')}
                onOpenWorksheet={() => setWorksheetOpen(true)}
              />
            )}
            {printWorksheet && <CalculationWorksheet getField={getField} />}
            </>
          ) : SELF_PAGING.has(activeTab) ? (
            <ActiveTable {...tableProps} />
          ) : (
            <div className="gov-page gov-page--exact">
              <ActiveTable {...tableProps} />
            </div>
          )}
          {(printPrepared || printAll) && (
            <div className={`print-tables${printAll ? '' : ' print-tables--preparing'}`} aria-hidden={!printAll || undefined} inert={!printAll}>
              <PrintRenderContext.Provider value={true}>
                <PrintTables selection={printSelection} {...tableProps} />
              </PrintRenderContext.Provider>
            </div>
          )}
        </main>
      </div>

      {prereqOpen && (
        <PrerequisitesDialog getField={getField} updateField={updateField} onClose={() => setPrereqOpen(false)} />
      )}

      {shortcutsOpen && <ShortcutHelp onClose={() => setShortcutsOpen(false)} />}

      {printDialogOpen && (() => {
        const judgmentSet = judgmentTargets;
        return (
        <div className="no-print" onClick={() => setPrintDialogOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: 8, padding: 20, minWidth: 340, maxHeight: '80vh', overflowY: 'auto', boxShadow: '0 8px 32px rgba(0,0,0,0.3)' }}>
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 4px' }}>印刷する表を選択</h2>
            <p style={{ fontSize: 12, color: '#666', margin: '0 0 12px' }}>第2表の判定結果に応じた記載対象の表を初期選択しています。チェックの追加・解除で自由に変更できます。</p>
            <div style={{ display: 'flex', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setAllSelection(() => true, true)} className="app-tool-btn">全選択</button>
              <button type="button" onClick={() => setAllSelection(() => false, false)} className="app-tool-btn">全解除</button>
              <button type="button" onClick={() => setAllSelection((tab) => hasData(tab), TABS.some((t) => hasData(t.id)))} className="app-tool-btn">入力済みのみ</button>
              <button type="button" onClick={() => setAllSelection((tab) => judgmentSet.has(tab), false)} className="app-tool-btn" title="第2表の判定結果に応じて記載対象となる表だけを選択します">第2表の判定で選択</button>
            </div>
            <p style={{ fontSize: 12, color: '#444', margin: '0 0 10px' }}>第2表の判定結果：<strong>{judgment.name}</strong></p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 4, borderBottom: '1px solid #eee' }}>
                {([
                  { label: 'お客様サマリー', note: '入力済みデータから現状と打ち手を自動整理', checked: printSummary, set: setPrintSummary },
                  { label: '計算過程（別紙）', note: '利益0・想定利益・退職金の試算を欄ごとに再計算', checked: printWorksheet, set: setPrintWorksheet },
                ]).map(({ label, note, checked, set }) => (
                  <label key={label} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, padding: '3px 4px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} />
                    <span style={{ fontWeight: 600 }}>{label}</span>
                    <span style={{ color: '#888', fontSize: 11 }}>{note}</span>
                    <span style={{ marginLeft: 'auto', color: '#888', fontSize: 11 }}>様式ではありません</span>
                  </label>
                ))}
              </div>
              {TABS.map((tab) => (
                <label key={tab.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, padding: '3px 4px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!printSelection[tab.id]} onChange={(e) => setPrintSelection((p) => ({ ...p, [tab.id]: e.target.checked }))} />
                  <span style={{ fontWeight: 600 }}>{tab.label}</span>
                  <span style={{ color: '#888', fontSize: 11 }}>{tab.subtitle}</span>
                  <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                    {judgmentSet.has(tab.id) && <span style={{ color: '#2563eb', fontSize: 11 }}>判定対象</span>}
                    {!hasData(tab.id) && <span style={{ color: '#bbb', fontSize: 11 }}>未入力</span>}
                  </span>
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <label className="print-page-number-option print-page-number-option--dialog">
                <input type="checkbox" checked={printPageNumbers} onChange={(event) => setPrintPageNumbers(event.target.checked)} />
                ページ番号を付ける
              </label>
              <button type="button" onClick={() => setPrintDialogOpen(false)} className="app-tool-btn">キャンセル</button>
              <button type="button" onClick={confirmPrintSelected} disabled={!hasPrintSelection} className="app-tool-btn" style={{ fontWeight: 700 }}>印刷</button>
            </div>
          </div>
        </div>
        );
      })()}

      {printTarget !== null && (
        <div className="no-print" style={{ position: 'fixed', inset: 0, zIndex: 2500, background: 'rgba(255,255,255,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
          <div style={{ background: '#333', color: '#fff', padding: '10px 22px', borderRadius: 8, fontSize: 14, boxShadow: '0 4px 16px rgba(0,0,0,0.3)' }}>印刷準備中…</div>
        </div>
      )}
    </div>
    </PrintRenderContext.Provider>
    </IntakeMarksContext.Provider>
  );
}
