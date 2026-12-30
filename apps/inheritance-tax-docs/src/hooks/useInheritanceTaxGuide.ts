import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import {
  STORAGE_KEYS,
  DOC_LIST_TYPE_LABELS,
  usesDeceasedName,
  isDocListType,
  getDataStorageKey,
  getTrashStorageKey,
  type DocListType,
  type EditableDocumentList,
  type Trash,
} from '@/constants';
import { generateId, initializeEditableList, initializeFromMasterData, type MasterCategoryPayload } from '@/utils/editableListUtils';
import { applyCaseTemplate, readCaseBook, saveCaseBook, type CaseSnapshot, type SavedCase, type CaseBook } from '@/utils/caseWorkspace';
import { exportToExcel } from '@/utils/excelExporter';
import { useCompanyInfo } from '@/shared/staff-directory/company';

const getMasterKey = (type: DocListType, selectedCompanyId: number | null) =>
  `${type}:${selectedCompanyId ?? 'legacy'}`;

export const useInheritanceTaxGuide = () => {
  const { company, status: companyStatus } = useCompanyInfo();
  const companyId = company.id;
  const [hideSubmittedInPrint, setHideSubmittedInPrint] = useState(() => {
    try { return localStorage.getItem('inheritance_tax_docs_print_remaining') === 'true'; } catch { return false; }
  });
  const [compactPrint, setCompactPrint] = useState(() => {
    try { return localStorage.getItem('inheritance_tax_docs_print_compact') === 'true'; } catch { return false; }
  });

  // 書類リスト種別
  const [docListType, setDocListType] = useState<DocListType>('inheritance-tax');
  const [targetYear, setTargetYear] = useState(() => new Date().getFullYear());

  // 編集可能な書類リスト
  const [documentList, setDocumentList] = useState<EditableDocumentList>(() =>
    initializeEditableList('inheritance-tax')
  );

  // ゴミ箱（削除した書類・カテゴリ）
  const [trash, setTrash] = useState<Trash>([]);

  // 担当者・お客様名
  const [clientName, setClientName] = useState('');
  const [deceasedName, setDeceasedName] = useState('');
  const [personInCharge, setPersonInCharge] = useState('');
  const [personInChargeContact, setPersonInChargeContact] = useState('');

  // 初期化完了フラグ
  const [readyScope, setReadyScope] = useState<string | null>(null);
  const [cases, setCases] = useState<SavedCase[]>([]);
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);
  const masterDefaultsRef = useRef<Record<string, EditableDocumentList>>({});
  const masterRequestRef = useRef(0);
  const currentScope = getMasterKey(docListType, companyId);
  const snapshot = useMemo<CaseSnapshot>(() => ({ clientName, deceasedName, personInCharge, personInChargeContact, targetYear, documentList, trash }), [clientName, deceasedName, personInCharge, personInChargeContact, targetYear, documentList, trash]);
  const restoreSnapshot = useCallback((data: CaseSnapshot) => {
    setClientName(data.clientName);
    setDeceasedName(data.deceasedName);
    setPersonInCharge(data.personInCharge);
    setPersonInChargeContact(data.personInChargeContact);
    setTargetYear(data.targetYear);
    setDocumentList(data.documentList);
    setTrash(data.trash);
  }, []);

  const loadPublishedMaster = useCallback(async (
    type: DocListType,
    year: number,
    applyToCurrentList: boolean,
    selectedCompanyId: number | null,
    expectedList?: EditableDocumentList,
  ) => {
    const requestId = ++masterRequestRef.current;
    try {
      const search = new URLSearchParams({ mode: 'published' });
      if (selectedCompanyId !== null) search.set('companyId', String(selectedCompanyId));
      const response = await fetch(`/inheritance-tax-docs/api/document-masters/${type}?${search.toString()}`);
      if (!response.ok) return;
      const data = await response.json() as { categories: MasterCategoryPayload[] };
      const list = initializeFromMasterData(data.categories, year);
      masterDefaultsRef.current[getMasterKey(type, selectedCompanyId)] = list;
      if (applyToCurrentList && requestId === masterRequestRef.current) setDocumentList(current => !expectedList || current === expectedList ? list : current);
    } catch { /* API停止時は組み込みマスタを使う */ }
  }, []);

  const restoreScope = useCallback((type: DocListType, selectedCompanyId: number | null, year: number) => {
    const scope = getMasterKey(type, selectedCompanyId);
    setSaveError(false);
    setSavedAt(null);
    let book: CaseBook = { activeId: null, cases: [] };
    let draft: Partial<CaseSnapshot> = {};
    try {
      book = readCaseBook(scope);
      const storedDraft = localStorage.getItem(`inheritance_tax_docs_draft_${scope}`);
      if (storedDraft) draft = JSON.parse(storedDraft) as Partial<CaseSnapshot>;
      else {
        draft = {
          clientName: localStorage.getItem(STORAGE_KEYS.clientName) ?? sessionStorage.getItem('tax_docs_customer_name') ?? '',
          deceasedName: localStorage.getItem(STORAGE_KEYS.deceasedName) ?? '',
          personInCharge: localStorage.getItem(STORAGE_KEYS.personInCharge) ?? localStorage.getItem('tax_docs_staff_name') ?? '',
          personInChargeContact: localStorage.getItem(STORAGE_KEYS.personInChargeContact) ?? '',
          documentList: JSON.parse(localStorage.getItem(getDataStorageKey(type, selectedCompanyId)) ?? 'null') ?? undefined,
          trash: JSON.parse(localStorage.getItem(getTrashStorageKey(type, selectedCompanyId)) ?? '[]'),
        };
      }
    } catch { setSaveError(true); }
    const active = book.cases.find(item => item.id === book.activeId);
    const stored = active ?? draft;
    const hasSavedList = Array.isArray(stored.documentList);
    const restoredList = hasSavedList ? stored.documentList! : initializeEditableList(type, year);
    restoreSnapshot({
      clientName: stored.clientName ?? '',
      deceasedName: stored.deceasedName ?? '',
      personInCharge: stored.personInCharge ?? '',
      personInChargeContact: stored.personInChargeContact ?? '',
      targetYear: stored.targetYear ?? year,
      documentList: restoredList,
      trash: stored.trash ?? [],
    });
    setCases(book.cases);
    setActiveCaseId(active?.id ?? null);
    setReadyScope(scope);
    void loadPublishedMaster(type, stored.targetYear ?? year, !hasSavedList, selectedCompanyId, restoredList);
  }, [loadPublishedMaster, restoreSnapshot]);

  useEffect(() => {
    if (companyStatus === 'loading') return;
    let type: DocListType = 'inheritance-tax';
    let year = new Date().getFullYear();
    try {
      const requested = new URLSearchParams(window.location.search).get('type') ?? localStorage.getItem(STORAGE_KEYS.docListType) ?? localStorage.getItem('tax_docs_tax_type');
      if (isDocListType(requested)) type = requested;
      const storedYear = Number(localStorage.getItem(STORAGE_KEYS.targetYear) ?? localStorage.getItem('tax_docs_year'));
      if (storedYear >= 2000 && storedYear <= 2100 && Number.isInteger(storedYear)) year = storedYear;
    } catch { /* 保存先が使えない場合にも画面を開く */ }
    setDocListType(type);
    restoreScope(type, companyId, year);
  }, [companyId, companyStatus, restoreScope]);

  // 案件単位で保存し、従来の作業データも下書きとして維持する。
  useEffect(() => {
    if (readyScope !== currentScope || companyStatus === 'loading') return;
    try {
      const saved = new Date().toISOString();
      if (activeCaseId) {
        const storedBook = readCaseBook(currentScope);
        const nextCases = storedBook.cases.map(item => item.id === activeCaseId ? { ...item, ...snapshot, updatedAt: saved } : item);
        const next = { activeId: activeCaseId, cases: nextCases };
        saveCaseBook(currentScope, next);
        setCases(nextCases);
      } else {
        localStorage.setItem(`inheritance_tax_docs_draft_${currentScope}`, JSON.stringify(snapshot));
        localStorage.setItem(getDataStorageKey(docListType, companyId), JSON.stringify(documentList));
        localStorage.setItem(getTrashStorageKey(docListType, companyId), JSON.stringify(trash));
        localStorage.setItem(STORAGE_KEYS.clientName, clientName);
        localStorage.setItem(STORAGE_KEYS.deceasedName, deceasedName);
        localStorage.setItem(STORAGE_KEYS.personInCharge, personInCharge);
        localStorage.setItem(STORAGE_KEYS.personInChargeContact, personInChargeContact);
      }
      localStorage.setItem(STORAGE_KEYS.docListType, docListType);
      localStorage.setItem(STORAGE_KEYS.targetYear, String(targetYear));
      setSavedAt(saved);
      setSaveError(false);
    } catch { setSaveError(true); }
  }, [readyScope, currentScope, companyStatus, activeCaseId, snapshot, docListType, companyId, documentList, trash, clientName, deceasedName, personInCharge, personInChargeContact, targetYear]);

  useEffect(() => {
    try {
      localStorage.setItem('inheritance_tax_docs_print_remaining', String(hideSubmittedInPrint));
      localStorage.setItem('inheritance_tax_docs_print_compact', String(compactPrint));
    } catch { /* 印刷は可能 */ }
  }, [hideSubmittedInPrint, compactPrint]);

  const handleDocListTypeChange = useCallback((newType: DocListType) => {
    if (newType === docListType) return;
    setDocListType(newType);
    restoreScope(newType, companyId, targetYear);
  }, [companyId, docListType, restoreScope, targetYear]);

  const openCase = useCallback((id: string | null) => {
    try {
      const storedBook = readCaseBook(currentScope);
      if (!activeCaseId) localStorage.setItem(`inheritance_tax_docs_draft_${currentScope}`, JSON.stringify(snapshot));
      const next = { activeId: id, cases: storedBook.cases.map(item => item.id === activeCaseId ? { ...item, ...snapshot, updatedAt: new Date().toISOString() } : item) };
      const selected = next.cases.find(item => item.id === id);
      if (id && !selected) return false;
      saveCaseBook(currentScope, next);
      setCases(next.cases);
      masterRequestRef.current++;
      if (selected) {
        setActiveCaseId(id);
        restoreSnapshot(selected);
      } else {
        restoreScope(docListType, companyId, targetYear);
      }
      return true;
    } catch { setSaveError(true); return false; }
  }, [currentScope, restoreSnapshot, restoreScope, docListType, companyId, targetYear, activeCaseId, snapshot]);

  const createCase = useCallback((title: string, includedCategories: string[] | null) => {
    const newCase: SavedCase = {
      ...(includedCategories === null ? snapshot : {
        ...snapshot,
        clientName: '',
        deceasedName: '',
        personInChargeContact: '',
        documentList: applyCaseTemplate(masterDefaultsRef.current[currentScope] ?? initializeEditableList(docListType, targetYear), includedCategories),
        trash: [],
      }),
      id: generateId(),
      title: title.trim(),
      updatedAt: new Date().toISOString(),
    };
    try {
      const storedBook = readCaseBook(currentScope);
      if (!activeCaseId) localStorage.setItem(`inheritance_tax_docs_draft_${currentScope}`, JSON.stringify(snapshot));
      const previous = storedBook.cases.map(item => item.id === activeCaseId ? { ...item, ...snapshot, updatedAt: newCase.updatedAt } : item);
      const next = { activeId: newCase.id, cases: [...previous, newCase] };
      saveCaseBook(currentScope, next);
      masterRequestRef.current++;
      setCases(next.cases);
      setActiveCaseId(newCase.id);
      restoreSnapshot(newCase);
      return true;
    } catch { setSaveError(true); return false; }
  }, [snapshot, currentScope, docListType, targetYear, restoreSnapshot, activeCaseId]);

  // ファイル読込で既存案件を上書きしないよう、別種別のデータは下書きとして開く。
  const setImportedType = useCallback((type: DocListType) => {
    masterRequestRef.current++;
    const scope = getMasterKey(type, companyId);
    try {
      const book = { ...readCaseBook(scope), activeId: null };
      saveCaseBook(scope, book);
      setCases(book.cases);
    } catch { setSaveError(true); }
    setActiveCaseId(null);
    setDocListType(type);
    setReadyScope(scope);
  }, [companyId]);
  const handleTargetYearChange = useCallback((newYear: number) => {
    if (!Number.isInteger(newYear) || newYear < 2000 || newYear > 2100) return;
    const oldReiwa = targetYear - 2018;
    const newReiwa = newYear - 2018;
    const oldLabel = oldReiwa === 1 ? '元' : String(oldReiwa);
    const newLabel = newReiwa === 1 ? '元' : String(newReiwa);
    setDocumentList((current) => current.map((category) => ({
      ...category,
      documents: category.documents.map((document) => ({
        ...document,
        name: document.name.replace(new RegExp(`令和${oldLabel}`, 'g'), `令和${newLabel}`),
        description: document.description.replace(new RegExp(`令和${oldLabel}`, 'g'), `令和${newLabel}`),
        howToGet: document.howToGet.replace(new RegExp(`令和${oldLabel}`, 'g'), `令和${newLabel}`),
      })),
    })));
    setTargetYear(newYear);
  }, [targetYear]);

  const resetToPublishedMaster = useCallback(() => {
    setDocumentList(masterDefaultsRef.current[getMasterKey(docListType, companyId)] ?? initializeEditableList(docListType, targetYear));
    setTrash([]);
  }, [companyId, docListType, targetYear]);

  // 現在の日付（セッション中不変）
  const currentDate = useMemo(() => new Date().toLocaleDateString('ja-JP', {
    year: 'numeric', month: '2-digit', day: '2-digit',
  }), []);

  const handlePrint = useCallback(() => { window.print(); }, []);

  const handleExcelExport = useCallback(() => {
    // 有効なカテゴリ・書類だけを抽出してExcelエクスポート
    exportToExcel({
      documentList,
      clientName,
      deceasedName: usesDeceasedName(docListType) ? deceasedName : '',
      personInCharge,
      // 連絡先は社員台帳の会社電話を唯一の元にする。手入力の旧データは出力しない。
      personInChargeContact: company.phone,
      company,
      docListType,
      excelTitle: `${DOC_LIST_TYPE_LABELS[docListType]} 資料準備ガイド`,
      filenamePrefix: `${DOC_LIST_TYPE_LABELS[docListType]}必要書類`,
    });
  }, [documentList, clientName, deceasedName, personInCharge, docListType, company]);

  const toggleHideSubmitted = useCallback(() => { setHideSubmittedInPrint(prev => !prev); }, []);
  const getTemplateCategories = () => (masterDefaultsRef.current[currentScope] ?? initializeEditableList(docListType, targetYear)).map(category => category.name);

  return {
    // State
    docListType,
    companyId,
    targetYear,
    hideSubmittedInPrint,
    compactPrint,
    setCompactPrint,
    cases,
    activeCaseId,
    openCase,
    createCase,
    getTemplateCategories,
    savedAt,
    saveError,
    isReady: readyScope === currentScope && companyStatus !== 'loading',
    currentScope,
    currentDate,
    clientName,
    deceasedName,
    personInCharge,
    personInChargeContact,
    documentList,
    trash,

    // Handlers
    handleDocListTypeChange,
    handleTargetYearChange,
    resetToPublishedMaster,
    handlePrint,
    handleExcelExport,
    toggleHideSubmitted,
    setClientName,
    setDeceasedName,
    setPersonInCharge,
    setPersonInChargeContact,
    setDocumentList,
    setTrash,
    setDocListType: setImportedType,
    setTargetYear,
  };
};
