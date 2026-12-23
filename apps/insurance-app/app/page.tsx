'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import SummaryDashboard from '@/components/SummaryDashboard';
import CoverageChart from '@/components/CoverageChart';
import CostChart from '@/components/CostChart';
import PolicyTable from '@/components/PolicyTable';
import PolicyForm from '@/components/PolicyForm';
import PolicyAnalysisSection, { analysisCardId } from '@/components/PolicyAnalysisSection';
import PrintCoverPage from '@/components/PrintCoverPage';
import PrintTocPage from '@/components/PrintTocPage';
import PrintPageNumber from '@/components/PrintPageNumber';
import CustomerModal from '@/components/CustomerModal';
import type { CustomerSettingsSection } from '@/components/CustomerModal';
import CsvImportDialog from '@/components/CsvImportDialog';
import PrintSelectionModal from '@/components/PrintSelectionModal';
import CaseListPage from '@/components/CaseListPage';
import CaseSidebar from '@/components/CaseSidebar';
import ToastContainer, { type ToastMessage } from '@/components/Toast';
import { PrintPagesProvider } from '@/components/PrintPageContext';
import { buildPrintPageKeys, type PrintPageKey } from '@/utils/printPages';
import { CASE_SECTIONS, sectionPanelClassName, type CaseSectionKey } from '@/utils/caseSections';
import { helpHrefForCase } from '@/utils/helpNavigation';
import type { Policy, FamilyMember, Agency, AppState, EvaluationOverride, ValuationSettings } from '@/types';
import { applyValuationRateToPolicy, EMPTY_VALUATION_SETTINGS, inferValuationSettings } from '@/utils/currencyUtils';
import { buildCaseSearch, parseCaseLocation, type CaseLocation } from '@/utils/caseLocation';
import { calcCurrentAge, formatWarekiDate } from '@/utils/dateUtils';
import { describePolicy, findSaveIssues } from '@/utils/policyValidation';
import { alignPoliciesToHolderAge } from '@/utils/policyTotals';
import {
  fetchAppState,
  saveAppState as apiSave,
  resetAppState,
  clearAppState,
  getExportUrl,
  getBackupUrl,
  downloadAppStateJson,
  fetchCases,
  fetchPortfolioInsights,
  isJsonStorageMode,
} from '@/lib/api';

import { AlertTriangle, CheckCircle2, Clock3, Printer, Trash2, FileUp, UserCog, Save, Upload, Download, Menu, ChevronDown, DatabaseBackup, XCircle } from 'lucide-react';

function getErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const error = 'error' in err ? (err as { error?: unknown }).error : undefined;
    if (typeof error === 'string' && error.trim()) return error;

    const message = 'message' in err ? (err as { message?: unknown }).message : undefined;
    if (typeof message === 'string' && message.trim() && !message.startsWith('API Error:')) return message;
  }
  return fallback;
}

function formatLastSavedAt(value?: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function Page() {
  const jsonStorageMode = isJsonStorageMode();
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [agency, setAgency] = useState<Agency>({
    name: "",
    representative: "",
    phone: ""
  });
  const [valuationSettings, setValuationSettings] = useState<ValuationSettings>(EMPTY_VALUATION_SETTINGS);
  const [isLoading, setIsLoading] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<Policy | null>(null);
  const [isPolicyFormOpen, setIsPolicyFormOpen] = useState(false);
  const [customerSettingsSection, setCustomerSettingsSection] = useState<CustomerSettingsSection | null>(null);
  const [printSelectionOpen, setPrintSelectionOpen] = useState(false);
  const [selectedPrintPageKeys, setSelectedPrintPageKeys] = useState<PrintPageKey[] | null>(null);
  const [printRequested, setPrintRequested] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // 保存を試みて止まったあとは、直し終わるまで残りの箇所を出し続ける
  const [showSaveIssues, setShowSaveIssues] = useState(false);
  const [isPolicyFormDirty, setIsPolicyFormDirty] = useState(false);
  const [analysisTargetId, setAnalysisTargetId] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<CaseSectionKey>('summary');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const addToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    setToasts(prev => [...prev, { id, type, text }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const markUnsaved = useCallback(() => {
    setHasUnsavedChanges(true);
    setSaveError(null);
  }, []);

  const applyState = useCallback((state: AppState) => {
    const nextValuationSettings = inferValuationSettings(state.valuationSettings, state.policies);
    setFamilyMembers(state.familyMembers);
    setPolicies(state.policies.map(policy => applyValuationRateToPolicy(policy, nextValuationSettings.usdJpyRate)));
    setAgency(state.agency);
    setValuationSettings(nextValuationSettings);
    setHasUnsavedChanges(false);
    setSaveError(null);
    setShowSaveIssues(false);
    setLastSavedAt(formatLastSavedAt(state.updatedAt) ?? new Date().toLocaleString('ja-JP', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }));
    setError(null);
  }, []);

  const loadFromApi = useCallback(async (caseId: string) => {
    setIsLoading(true);
    try {
      const state = await fetchAppState(caseId);
      applyState(state);
      return true;
    } catch (err) {
      addToast('error', getErrorMessage(err, 'データの読み込みに失敗しました'));
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [applyState, addToast]);

  const writeLocation = useCallback((location: CaseLocation, mode: 'push' | 'replace') => {
    const url = `${window.location.pathname}${buildCaseSearch(location)}`;
    if (mode === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  }, []);

  const closeCase = useCallback(() => {
    setActiveCaseId(null);
    setHasUnsavedChanges(false);
    setSaveError(null);
    setShowSaveIssues(false);
    setError(null);
    setMenuOpen(false);
    setIsPolicyFormOpen(false);
    setIsPolicyFormDirty(false);
    setEditingPolicy(null);
    setCustomerSettingsSection(null);
    setCsvImportOpen(false);
    setPrintSelectionOpen(false);
  }, []);

  const openCase = useCallback((caseId: string, section: CaseSectionKey) => {
    setActiveCaseId(caseId);
    setActiveSection(section);
    // 読み込めない案件(消された・URL の id が古い)で空の画面に留まらないよう一覧へ戻す
    void loadFromApi(caseId).then(ok => {
      if (ok) return;
      closeCase();
      writeLocation({ caseId: null, section: 'summary' }, 'replace');
    });
  }, [closeCase, loadFromApi, writeLocation]);

  const handleSelectCase = useCallback((caseId: string) => {
    writeLocation({ caseId, section: 'summary' }, 'push');
    openCase(caseId, 'summary');
  }, [openCase, writeLocation]);

  const showSection = useCallback((section: CaseSectionKey, mode: 'push' | 'replace') => {
    setActiveSection(section);
    writeLocation({ caseId: activeCaseId, section }, mode);
    window.scrollTo(0, 0);
  }, [activeCaseId, writeLocation]);

  const handleSelectSection = useCallback((section: CaseSectionKey) => showSection(section, 'replace'), [showSection]);

  // 証券一覧から飛んだときだけは、ブラウザの「戻る」で一覧へ戻れるように履歴へ積む
  const handleOpenAnalysis = (policyId: string) => {
    showSection('analysis', 'push');
    setAnalysisTargetId(policyId);
  };

  useEffect(() => {
    if (!analysisTargetId) return;
    document.getElementById(analysisCardId(analysisTargetId))?.scrollIntoView();
    setAnalysisTargetId(null);
  }, [analysisTargetId]);

  // 再読込や「使い方」からの戻り(/?case=...&section=...)では、同じお客様・同じ画面を開く
  const initialLocationHandled = useRef(false);
  useEffect(() => {
    if (initialLocationHandled.current) return;
    initialLocationHandled.current = true;
    const { caseId, section } = parseCaseLocation(window.location.search);
    if (caseId) openCase(caseId, section);
  }, [openCase]);

  const hasPendingInput = hasUnsavedChanges || isPolicyFormDirty;

  useEffect(() => {
    const handler = () => {
      const { caseId, section } = parseCaseLocation(window.location.search);
      if (caseId === activeCaseId) {
        setActiveSection(section);
        return;
      }
      if (activeCaseId && hasPendingInput && !window.confirm('未保存の変更があります。破棄して移動しますか？')) {
        writeLocation({ caseId: activeCaseId, section: activeSection }, 'push');
        return;
      }
      closeCase();
      if (caseId) openCase(caseId, section);
    };
    window.addEventListener('popstate', handler);
    return () => window.removeEventListener('popstate', handler);
  }, [activeCaseId, activeSection, closeCase, hasPendingInput, openCase, writeLocation]);

  const handleBackToList = () => {
    if (hasPendingInput && !window.confirm('未保存の変更があります。破棄してお客様一覧に戻りますか？')) return;
    closeCase();
    writeLocation({ caseId: null, section: 'summary' }, 'push');
  };

  const loadSampleData = async () => {
    if (!activeCaseId) return;
    if (!window.confirm(`${customerLabel}のご家族・証券・代理店情報を、すべてサンプルデータに置き換えます。\n元に戻せません。よろしいですか？`)) return;
    setIsLoading(true);
    try {
      const state = await resetAppState(activeCaseId);
      applyState(state);
      addToast('success', 'サンプルデータに置き換えました');
    } catch (err) {
      addToast('error', getErrorMessage(err, 'サンプル読込に失敗しました'));
    }
    setIsLoading(false);
  };

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (hasPendingInput) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasPendingInput]);

  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      menuRef.current?.querySelector<HTMLButtonElement>('.dropdown-trigger')?.focus();
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!activeCaseId) return;
    const mobileQuery = window.matchMedia('(max-width: 900px)');
    const collapseForMobile = () => {
      if (mobileQuery.matches) setSidebarCollapsed(true);
    };
    collapseForMobile();
    mobileQuery.addEventListener('change', collapseForMobile);
    return () => mobileQuery.removeEventListener('change', collapseForMobile);
  }, [activeCaseId]);

  // JSONモード用: 案件タイトルと診断コメントも添えてダウンロード(localStorageから同期解決)
  const downloadJsonWithExtras = async (caseId: string) => {
    const [{ insights }, cases] = await Promise.all([
      fetchPortfolioInsights(caseId),
      fetchCases(),
    ]);
    downloadAppStateJson(
      { familyMembers, policies, agency, valuationSettings },
      {
        caseTitle: cases.find(c => c.id === caseId)?.title,
        portfolioInsights: insights.map(({ type, text, isCustom }) => ({ type, text, isCustom })),
      },
    );
  };

  const handleBackup = async () => {
    if (jsonStorageMode) {
      if (!activeCaseId) return;
      await downloadJsonWithExtras(activeCaseId);
      addToast('success', 'JSONバックアップをダウンロードしました');
      return;
    }
    window.open(getBackupUrl(), '_blank');
    addToast('success', 'バックアップをダウンロードしています');
  };

  const self = familyMembers.find(m => m.relationship === "本人") || familyMembers[0];
  const customerLabel = self?.name ? `${self.name} 様` : 'このお客様';

  useEffect(() => {
    const context = activeCaseId
      ? (self?.name ? `${self.name} 様` : 'お客様詳細')
      : 'お客様一覧';
    document.title = `保険証券分析・診断｜${context}`;
  }, [activeCaseId, self?.name]);
  const displayAge = self ? calcCurrentAge(self.birthDate) : null;
  const hasKnownCurrentAge = displayAge !== null;
  const birthDateLabel = self?.birthDate ? `${formatWarekiDate(self.birthDate) || self.birthDate}生` : '生年月日未入力';
  const ageLabel = displayAge === null ? '年齢未入力' : `${displayAge}歳`;

  const handleAddOrUpdatePolicy = (policy: Policy) => {
    if (editingPolicy) {
      setPolicies(policies.map(p => p.id === policy.id ? policy : p));
      setEditingPolicy(null);
    } else {
      setPolicies([...policies, policy]);
    }
    markUnsaved();
    addToast('success', '証券一覧に反映しました。「変更を保存」を押すと確定します');
  };

  const handleAddFamilyMemberFromPolicy = useCallback((member: FamilyMember) => {
    setFamilyMembers(prev => {
      if (prev.some(existing => existing.id === member.id)) {
        return prev.map(existing => existing.id === member.id ? { ...existing, ...member } : existing);
      }
      return [...prev, member];
    });
    markUnsaved();
  }, [markUnsaved]);

  const handleDeletePolicy = (id: string) => {
    const policy = policies.find(p => p.id === id);
    if (!policy) return;
    if (window.confirm(`次の証券を一覧から削除しますか？\n\n${describePolicy(policy)}\n\n「変更を保存」を押すと確定します。`)) {
      setPolicies(policies.filter(p => p.id !== id));
      markUnsaved();
    }
  };

  const handleReorderPolicy = (draggedId: string, targetId: string, position: 'before' | 'after') => {
    setPolicies(currentPolicies => {
      const fromIndex = currentPolicies.findIndex(policy => policy.id === draggedId);
      const targetIndex = currentPolicies.findIndex(policy => policy.id === targetId);

      if (fromIndex === -1 || targetIndex === -1 || fromIndex === targetIndex) {
        return currentPolicies;
      }

      const nextPolicies = [...currentPolicies];
      const [movedPolicy] = nextPolicies.splice(fromIndex, 1);
      const targetIndexAfterRemoval = nextPolicies.findIndex(policy => policy.id === targetId);
      const insertionIndex = position === 'after' ? targetIndexAfterRemoval + 1 : targetIndexAfterRemoval;

      nextPolicies.splice(insertionIndex, 0, movedPolicy);
      return nextPolicies;
    });
    markUnsaved();
  };

  const handleUpdateNote = (policyId: string, note: string) => {
    setPolicies(prev => prev.map(p => p.id === policyId ? { ...p, consultantNote: note } : p));
    markUnsaved();
  };

  const handleUpdateEvaluations = (policyId: string, overrides: EvaluationOverride[]) => {
    setPolicies(prev => prev.map(p => p.id === policyId ? { ...p, evaluationOverrides: overrides } : p));
    markUnsaved();
  };

  const handleEditStart = (policy: Policy) => {
    setEditingPolicy(policy);
    setIsPolicyFormOpen(true);
  };

  const handlePrint = () => {
    setPrintSelectionOpen(true);
  };

  const handleClear = async () => {
    if (!activeCaseId) return;
    if (!window.confirm(`${customerLabel}のご家族・証券・代理店情報を、すべて消去します。\n元に戻せません。よろしいですか？`)) return;
    setIsLoading(true);
    try {
      const state = await clearAppState(activeCaseId);
      applyState(state);
      addToast('success', 'データを消去しました');
    } catch (err) {
      addToast('error', getErrorMessage(err, 'データ消去に失敗しました'));
    }
    setIsLoading(false);
  };

  const allSaveIssues = useMemo(
    () => findSaveIssues(familyMembers, policies, agency, valuationSettings),
    [familyMembers, policies, agency, valuationSettings],
  );
  const saveIssues = showSaveIssues ? allSaveIssues : [];

  const handleSave = async () => {
    if (!activeCaseId) return;
    if (allSaveIssues.length > 0) {
      setShowSaveIssues(true);
      addToast('warning', `直すところが${allSaveIssues.length}件あるため、保存していません`);
      window.scrollTo(0, 0);
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    setError(null);
    try {
      const normalizedPolicies = policies.map(policy => applyValuationRateToPolicy(policy, valuationSettings.usdJpyRate));
      const state = await apiSave(activeCaseId, {
        familyMembers,
        policies: normalizedPolicies,
        agency,
        valuationSettings,
      });
      applyState(state);
      addToast('success', '保存しました');
    } catch (err) {
      const message = getErrorMessage(err, '保存に失敗しました');
      setSaveError(message);
      setHasUnsavedChanges(true);
      addToast('error', message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleExport = async () => {
    if (!activeCaseId) return;
    if (jsonStorageMode) {
      await downloadJsonWithExtras(activeCaseId);
      return;
    }
    window.open(getExportUrl(activeCaseId), '_blank');
  };

  const handleCsvImported = (state: AppState) => {
    applyState(state);
    setCsvImportOpen(false);
  };

  const handleSaveModal = async (
    section: CustomerSettingsSection,
    updatedFamily: FamilyMember[],
    updatedAgency: Agency,
    updatedValuationSettings: ValuationSettings,
  ) => {
    if (!activeCaseId) return;
    const normalizedPolicies = policies.map(policy =>
      applyValuationRateToPolicy(policy, updatedValuationSettings.usdJpyRate)
    );
    const issues = findSaveIssues(updatedFamily, normalizedPolicies, updatedAgency, updatedValuationSettings);
    if (issues.length > 0) {
      // 証券側の不足は、この画面を閉じたあとに一覧の上の案内から直せるようにしておく
      if (issues.some(issue => issue.policyId)) setShowSaveIssues(true);
      throw new Error(`保存していません。${issues[0].message}${issues.length > 1 ? `（ほか${issues.length - 1}件）` : ''}`);
    }

    setIsSaving(true);
    setSaveError(null);
    setError(null);
    try {
      const state = await apiSave(activeCaseId, {
        familyMembers: updatedFamily,
        policies: normalizedPolicies,
        agency: updatedAgency,
        valuationSettings: updatedValuationSettings,
      });
      applyState(state);
      const savedLabel = section === 'family'
        ? '世帯・家族情報'
        : section === 'valuation' ? '現在評価用の為替レート' : '代理店情報';
      addToast('success', `${savedLabel}を保存しました`);
    } catch (err) {
      const message = getErrorMessage(err, '基本情報の保存に失敗しました');
      setSaveError(message);
      setHasUnsavedChanges(true);
      addToast('error', message);
      throw err;
    } finally {
      setIsSaving(false);
    }
  };

  // 出力できるページ = 表示できるセクション。印刷ページ番号もサイドバーの項目も同じ条件から導出する
  // グラフの横軸は本人の年齢。配偶者などの証券は年齢差ぶんずらして載せる
  const chartPolicies = useMemo(
    () => displayAge === null ? policies : alignPoliciesToHolderAge(policies, familyMembers, displayAge),
    [displayAge, familyMembers, policies],
  );
  const hasPrintableCharts = displayAge !== null;
  const hasPrintableAnalysis = displayAge !== null && policies.length > 0;
  const hasBeneficiaryPage = hasPrintableAnalysis && policies.some(p => p.deathBenefitDisease > 0);
  const availablePrintPageKeys = useMemo(
    () => buildPrintPageKeys({
      hasChartsPage: hasPrintableCharts,
      hasAnalysisPages: hasPrintableAnalysis,
      hasBeneficiaryPage,
      policies,
    }),
    [hasPrintableCharts, hasPrintableAnalysis, hasBeneficiaryPage, policies],
  );
  const printPageKeys = selectedPrintPageKeys ?? availablePrintPageKeys;

  useEffect(() => {
    if (!printRequested) return;
    const frame = window.requestAnimationFrame(() => {
      window.print();
      setPrintRequested(false);
      setSelectedPrintPageKeys(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [printRequested, printPageKeys]);

  if (!activeCaseId) {
    return <CaseListPage onSelect={handleSelectCase} />;
  }

  if (isLoading) {
    return <div className="loading-screen">データを読み込んでいます...</div>;
  }

  const sectionAvailability: Record<CaseSectionKey, boolean> = {
    summary: true,
    charts: hasPrintableCharts,
    beneficiary: hasBeneficiaryPage,
    overview: hasPrintableAnalysis,
    analysis: hasPrintableAnalysis,
  };
  const availableSections = CASE_SECTIONS.filter(section => sectionAvailability[section.key]);
  // 証券を削除するなどで選択中のセクションが消えた場合はサマリーに戻す(レンダー中に解決)
  const currentSection: CaseSectionKey = sectionAvailability[activeSection] ? activeSection : 'summary';

  const saveStatus = isSaving
    ? { kind: 'saving', icon: Clock3, label: '保存中...', detail: '書き込んでいます' }
    : saveError || saveIssues.length > 0
      ? { kind: 'error', icon: XCircle, label: '保存できていません', detail: saveError ?? `直すところが${saveIssues.length}件あります` }
      : hasUnsavedChanges
        ? { kind: 'unsaved', icon: AlertTriangle, label: '未保存', detail: '「変更を保存」で確定します' }
        : { kind: 'saved', icon: CheckCircle2, label: '保存済み', detail: lastSavedAt ? `${lastSavedAt} 更新` : '変更はありません' };
  const SaveStatusIcon = saveStatus.icon;

  return (
    <PrintPagesProvider pageKeys={printPageKeys}>
      <div className={[
        'App',
        'app-shell',
        sidebarCollapsed ? 'sidebar-collapsed' : '',
        printPageKeys.includes('summary') ? '' : 'print-without-summary',
      ].filter(Boolean).join(' ')}>
        <PrintCoverPage
          customerName={self?.name || ""}
          agency={agency}
          selected={printPageKeys.includes('cover')}
        />
        <PrintTocPage policies={policies} customerName={self?.name || ""} />

        {printSelectionOpen && (
          <PrintSelectionModal
            availablePageKeys={availablePrintPageKeys}
            policies={policies}
            onConfirm={(pageKeys) => {
              setSelectedPrintPageKeys(pageKeys);
              setPrintSelectionOpen(false);
              setPrintRequested(true);
            }}
            onClose={() => setPrintSelectionOpen(false)}
          />
        )}

        {customerSettingsSection && (
          <CustomerModal
            section={customerSettingsSection}
            familyMembers={familyMembers}
            agency={agency}
            valuationSettings={valuationSettings}
            hasUsdPolicies={policies.some(policy => policy.currency === 'USD')}
            policies={policies}
            onSave={(updatedFamily, updatedAgency, updatedValuationSettings) =>
              handleSaveModal(customerSettingsSection, updatedFamily, updatedAgency, updatedValuationSettings)}
            onClose={() => setCustomerSettingsSection(null)}
          />
        )}

        {csvImportOpen && (
          <CsvImportDialog
            caseId={activeCaseId}
            onClose={() => setCsvImportOpen(false)}
            onImported={handleCsvImported}
          />
        )}

        <ToastContainer toasts={toasts} onDismiss={dismissToast} />

        <header className="app-header">
          <div className="header-title-area">
            <h1 className="app-title">保険証券分析・診断ダッシュボード</h1>
            <button
              type="button"
              className="customer-summary-display"
              onClick={() => setCustomerSettingsSection('family')}
              title="世帯・家族情報を編集"
              aria-label={`${self?.name || 'お客様'}様の世帯・家族情報を編集`}
            >
              <span className="customer-name-tag">{self?.name ? `${self.name} 様` : '氏名未入力'}</span>
              <span className="customer-meta-tag">({birthDateLabel} | {ageLabel} | 世帯人数: {familyMembers.length}名)</span>
              <UserCog size={16} className="customer-edit-icon" aria-hidden="true" />
            </button>
          </div>
          <div className="header-actions">
            <div
              className={`save-status save-status-${saveStatus.kind}`}
              role={saveStatus.kind === 'error' ? 'alert' : 'status'}
              aria-live="polite"
              title={saveStatus.detail}
            >
              <SaveStatusIcon size={16} />
              <span className="save-status-label">{saveStatus.label}</span>
              <span className="save-status-detail">{saveStatus.detail}</span>
            </div>
            <div className="dropdown-wrapper" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen(v => !v)}
                className="dropdown-trigger"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
              >
                <Menu size={16} /> データ管理 <ChevronDown size={12} />
              </button>
              {menuOpen && (
                <div className="dropdown-menu">
                  {!jsonStorageMode && (
                    <button onClick={() => { setMenuOpen(false); setCsvImportOpen(true); }}>
                      <Upload size={16} /> CSV取込
                    </button>
                  )}
                  <button onClick={() => { setMenuOpen(false); handleExport(); }}>
                    <Download size={16} /> JSON出力
                  </button>
                  {!jsonStorageMode && (
                    <>
                      <hr />
                      <button onClick={() => { setMenuOpen(false); handleBackup(); }}>
                        <DatabaseBackup size={16} /> バックアップ
                      </button>
                    </>
                  )}
                  <hr />
                  <button className="dropdown-danger" onClick={() => { setMenuOpen(false); loadSampleData(); }}>
                    <FileUp size={16} /> サンプル読込
                  </button>
                  <button className="dropdown-danger" onClick={() => { setMenuOpen(false); handleClear(); }}>
                    <Trash2 size={16} /> データ消去
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleSave}
              className="save-button"
              disabled={!hasUnsavedChanges || isSaving}
              aria-label={isSaving ? '変更を保存中' : '変更を保存'}
            >
              <Save size={16} aria-hidden="true" /> {isSaving ? '保存中...' : '変更を保存'}
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="print-button"
              title="印刷 / PDF保存"
              aria-label="印刷またはPDF保存"
            >
              <Printer size={16} aria-hidden="true" /> <span>印刷</span>
            </button>
          </div>
        </header>

        <CaseSidebar
          sections={availableSections}
          activeKey={currentSection}
          onSelect={handleSelectSection}
          counts={{ summary: policies.length, analysis: policies.length }}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed(v => !v)}
          onOpenFamily={() => setCustomerSettingsSection('family')}
          onOpenValuation={() => setCustomerSettingsSection('valuation')}
          onOpenAgency={() => setCustomerSettingsSection('agency')}
          onBackToList={handleBackToList}
          helpHref={helpHrefForCase(activeCaseId)}
        />

        <div className="main-area">
          {error && (
            <div className="error-banner">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} className="error-close-btn" aria-label="エラーを閉じる">&times;</button>
            </div>
          )}

          {saveIssues.length > 0 && (
            <div className="save-issues no-print" role="region" aria-label="保存する前に直すところ">
              <strong>保存する前に、次の{saveIssues.length}件を直してください</strong>
              <ul>
                {saveIssues.map(({ message, policyId }) => {
                  const policy = policies.find(item => item.id === policyId);
                  return (
                    <li key={`${policyId ?? ''}:${message}`}>
                      <span>{message}</span>
                      <button
                        type="button"
                        onClick={() => policy ? handleEditStart(policy) : setCustomerSettingsSection(message.includes('レート') ? 'valuation' : 'family')}
                      >
                        {policy ? 'この証券を開く' : '基本情報を開く'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <main>
            <section className={sectionPanelClassName(
              'summary',
              currentSection,
              `print-summary-page print-page${printPageKeys.includes('summary') ? '' : ' print-excluded'}`,
            )}>
              {!hasKnownCurrentAge && policies.length > 0 && (
                <div className="age-analysis-notice no-print">
                  <AlertTriangle size={20} />
                  <div>
                    <strong>年齢を使う集計・グラフ・診断は非表示にしています</strong>
                    <p>本人の生年月日が未入力のため、現在年齢が必要な結果を計算できません。生年月日を入力すると自動で表示されます。</p>
                  </div>
                  <button type="button" onClick={() => setCustomerSettingsSection('family')}>
                    世帯・家族情報を開く
                  </button>
                </div>
              )}

              <SummaryDashboard policies={policies} familyMembers={familyMembers} currentAge={displayAge} />

              <PolicyTable
                policies={policies}
                familyMembers={familyMembers}
                currentAge={displayAge}
                valuationSettings={valuationSettings}
                onDelete={handleDeletePolicy}
                onEdit={handleEditStart}
                onAddNew={() => setIsPolicyFormOpen(true)}
                onReorder={handleReorderPolicy}
                onOpenAnalysis={hasPrintableAnalysis ? handleOpenAnalysis : undefined}
              />

              <PrintPageNumber pageKey="summary" />
            </section>

            {hasPrintableCharts && displayAge !== null && (
              <div className={sectionPanelClassName(
                'charts',
                currentSection,
                `charts-container print-page${printPageKeys.includes('charts') ? '' : ' print-excluded'}`,
              )}>
                <div className="chart-item">
                  <CoverageChart policies={chartPolicies} currentAge={displayAge} />
                </div>
                <div className="chart-item">
                  <CostChart policies={chartPolicies} currentAge={displayAge} />
                </div>
                <PrintPageNumber pageKey="charts" />
              </div>
            )}

            {hasPrintableAnalysis && displayAge !== null && (
              <PolicyAnalysisSection
                caseId={activeCaseId!}
                policies={policies}
                currentAge={displayAge}
                familyMembers={familyMembers}
                onUpdateNote={handleUpdateNote}
                onUpdateEvaluations={handleUpdateEvaluations}
                activeSection={currentSection}
                printPageKeys={printPageKeys}
              />
            )}

            <PolicyForm
              isOpen={isPolicyFormOpen}
              onClose={() => { setIsPolicyFormOpen(false); setEditingPolicy(null); }}
              onAdd={handleAddOrUpdatePolicy}
              onDirtyChange={setIsPolicyFormDirty}
              onAddFamilyMember={handleAddFamilyMemberFromPolicy}
              familyMembers={familyMembers}
              existingPolicies={policies}
              editingPolicy={editingPolicy}
              valuationSettings={valuationSettings}
            />

          </main>
        </div>
      </div>
    </PrintPagesProvider>
  );
}
