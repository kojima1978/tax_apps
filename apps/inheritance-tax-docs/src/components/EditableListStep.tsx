import {
  DndContext,
  closestCenter,
  DragOverlay,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useId, useState, useMemo, useCallback, useEffect } from 'react';
import { Plus, Printer, Search, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useInheritanceTaxGuide } from '@/hooks/useInheritanceTaxGuide';
import { useEditableListEditing } from '@/hooks/useEditableListEditing';
import { useDragAndDrop } from '@/hooks/useDragAndDrop';
import { useToast } from '@/hooks/useToast';
import { SortableDocumentItem, DragOverlayItem } from '@/components/ui/SortableDocumentItem';
import { SortableCategoryCard, CategoryDragOverlay } from '@/components/ui/SortableCategoryCard';
import { EditToolbar } from '@/components/ui/EditToolbar';
import { CategoryTabs } from '@/components/ui/CategoryTabs';
import { AddCategoryForm } from '@/components/ui/AddCategoryForm';
import { PrintSection } from '@/components/ui/PrintSection';
import { DialogOverlay } from '@/components/ui/ConfirmDialog';
import { ToastContainer } from '@/components/ui/Toast';
import { EmptyState } from '@/components/ui/EmptyState';
import { Dialogs } from '@/components/ui/Dialogs';
import { DocumentFormModal } from '@/components/ui/DocumentFormModal';
import { TrashModal } from '@/components/ui/TrashModal';
import { AcquisitionGuideSelectorDialog } from '@/components/AcquisitionGuideSelectorDialog';
import { SelectedAcquisitionGuidePrint } from '@/components/SelectedAcquisitionGuidePrint';
import { useAcquisitionGuideImages } from '@/hooks/useAcquisitionGuideImages';
import { pendingAcquisitionGuideIds, type AcquisitionGuideId } from '@/constants/acquisitionGuides';
import { usesDeceasedName } from '@/constants';
import { TOAST_MESSAGES, UNDO_LABEL } from '@/constants/messages';
import { getContactLine, getFullAddress, useCompanyInfo, type CompanyInfo } from '@/shared/staff-directory/company';

const nextFrame = () => new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
const waitForMilliseconds = (milliseconds: number) => new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));

const preloadImage = (src: string) => new Promise<void>((resolve) => {
  const image = new Image();
  const timeout = window.setTimeout(resolve, 4000);
  const finish = () => { window.clearTimeout(timeout); resolve(); };
  image.onload = () => { void image.decode().catch(() => undefined).finally(finish); };
  image.onerror = finish;
  image.src = src;
});

const waitForRenderedGuideImages = async (): Promise<void> => {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const images = Array.from(document.querySelectorAll<HTMLImageElement>('.guide-selection-print img'));
    if (images.every((image) => image.complete && image.naturalWidth > 0)) {
      await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
      return;
    }
    await waitForMilliseconds(100);
  }
};

export const EditableListStep = ({ initialAcquisitionGuideSelectorOpen = false }: { initialAcquisitionGuideSelectorOpen?: boolean }) => {
  const navigate = useNavigate();
  const { company } = useCompanyInfo();
  const {
    docListType,
    targetYear,
    hideSubmittedInPrint,
    currentDate,
    clientName,
    deceasedName,
    personInCharge,
    personInChargeContact,
    documentList,
    trash,
    handleDocListTypeChange,
    handleTargetYearChange,
    resetToPublishedMaster,
    handleExcelExport,
    toggleHideSubmitted,
    setClientName,
    setDeceasedName,
    setPersonInCharge,
    setPersonInChargeContact,
    setDocumentList,
    setTrash,
    setDocListType,
    setTargetYear,
  } = useInheritanceTaxGuide();

  const { toasts, addToast, removeToast } = useToast();

  const editing = useEditableListEditing({
    documentList,
    setDocumentList,
    trash,
    setTrash,
    clientName,
    setClientName,
    deceasedName,
    setDeceasedName,
    personInCharge,
    setPersonInCharge,
    personInChargeContact,
    setPersonInChargeContact,
    docListType,
    setDocListType,
    targetYear,
    setTargetYear,
    onResetToDefault: resetToPublishedMaster,
  });

  const dnd = useDragAndDrop(documentList, setDocumentList);
  const dndId = useId();
  const categoryTabsId = useId();
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [pendingOnly, setPendingOnly] = useState(false);
  const activeCategoryId = selectedCategoryId === 'all' || documentList.some((category) => category.id === selectedCategoryId)
    ? selectedCategoryId!
    : documentList[0]?.id ?? 'all';
  const chosenCategories = activeCategoryId === 'all'
    ? documentList
    : documentList.filter((category) => category.id === activeCategoryId);
  const normalizedQuery = query.trim().normalize('NFKC').toLocaleLowerCase('ja-JP');
  const filtering = Boolean(normalizedQuery) || pendingOnly;
  const matches = (value: string) => value.normalize('NFKC').toLocaleLowerCase('ja-JP').includes(normalizedQuery);
  const visibleCategories = chosenCategories.map(category => ({
    category,
    documents: category.documents.map((doc, index) => ({ doc, index })).filter(({ doc }) =>
      (!pendingOnly || (!category.isDisabled && !doc.checked && !doc.excluded)) &&
      (matches(category.name) || [doc.name, doc.description, doc.howToGet, ...doc.specificNames.map(item => item.text)].some(matches))),
  })).filter(item => !filtering || item.documents.length > 0);
  const visibleCount = visibleCategories.reduce((total, item) => total + item.documents.length, 0);
  const { images: acquisitionGuideImages, reload: reloadAcquisitionGuideImages } = useAcquisitionGuideImages();
  const [showAcquisitionGuideSelector, setShowAcquisitionGuideSelector] = useState(initialAcquisitionGuideSelectorOpen);
  const [selectedAcquisitionGuideIds, setSelectedAcquisitionGuideIds] = useState<AcquisitionGuideId[]>([]);
  const [printOutput, setPrintOutput] = useState<'list' | 'acquisition-guides'>('list');
  const [showListPreview, setShowListPreview] = useState(false);
  const [compactPrint, setCompactPrint] = useState(false);
  const [isPreparingGuidePrint, setIsPreparingGuidePrint] = useState(false);

  useEffect(() => {
    if (initialAcquisitionGuideSelectorOpen) setShowAcquisitionGuideSelector(true);
  }, [initialAcquisitionGuideSelectorOpen]);

  const printAfterRender = useCallback(async (output: 'list' | 'acquisition-guides') => {
    setPrintOutput(output);
    try {
      await nextFrame();
      await nextFrame();
      if (output === 'acquisition-guides') await waitForRenderedGuideImages();
      window.print();
    } finally {
      setPrintOutput('list');
    }
  }, []);

  const printSelectedAcquisitionGuides = useCallback(async () => {
    if (selectedAcquisitionGuideIds.length === 0 || isPreparingGuidePrint) return;
    setIsPreparingGuidePrint(true);
    try {
      const refreshedImages = await reloadAcquisitionGuideImages();
      const availableImages = refreshedImages ?? acquisitionGuideImages;
      const selectedSet = new Set(selectedAcquisitionGuideIds);
      await Promise.all(availableImages
        .filter((image) => selectedSet.has(image.guideId))
        .map((image) => preloadImage(image.contentUrl)));
      await printAfterRender('acquisition-guides');
    } finally {
      setIsPreparingGuidePrint(false);
    }
  }, [acquisitionGuideImages, isPreparingGuidePrint, printAfterRender, reloadAcquisitionGuideImages, selectedAcquisitionGuideIds]);

  const closeAcquisitionGuideSelector = useCallback(() => {
    if (isPreparingGuidePrint) return;
    setShowAcquisitionGuideSelector(false);
    if (initialAcquisitionGuideSelectorOpen) navigate('/', { replace: true });
  }, [initialAcquisitionGuideSelectorOpen, isPreparingGuidePrint, navigate]);

  const openSingleAcquisitionGuide = useCallback((guideId: AcquisitionGuideId) => {
    setSelectedAcquisitionGuideIds([guideId]);
    setShowAcquisitionGuideSelector(true);
  }, []);

  // ドラッグオーバーレイ用の番号を算出
  const dragOverlayCatNumber = useMemo(() => {
    if (!dnd.activeCategory) return undefined;
    const idx = documentList.findIndex(c => c.id === dnd.activeCategory?.id);
    return idx !== -1 ? idx + 1 : undefined;
  }, [dnd.activeCategory, documentList]);

  const dragOverlayDocNumber = useMemo(() => {
    if (!dnd.activeDocument) return undefined;
    for (const cat of documentList) {
      const idx = cat.documents.findIndex(d => d.id === dnd.activeDocument?.id);
      if (idx !== -1) return `${idx + 1}`;
    }
    return undefined;
  }, [dnd.activeDocument, documentList]);

  // ─── ローディング ───
  const [isExporting, setIsExporting] = useState(false);

  const handleExcelExportWithLoading = useCallback(async () => {
    setIsExporting(true);
    try {
      await Promise.resolve(handleExcelExport());
      addToast(TOAST_MESSAGES.excelExportSuccess, 'success');
    } catch {
      addToast(TOAST_MESSAGES.excelExportError, 'error');
    } finally {
      setIsExporting(false);
    }
  }, [handleExcelExport, addToast]);

  const handleJsonExportWithToast = useCallback(() => {
    editing.handleJsonExport();
    addToast(TOAST_MESSAGES.jsonExportSuccess, 'success');
  }, [editing.handleJsonExport, addToast]);

  const handleResetWithToast = useCallback(() => {
    editing.handleResetToDefault();
    addToast(TOAST_MESSAGES.resetSuccess, 'info');
  }, [editing.handleResetToDefault, addToast]);

  const handleImportWithToast = useCallback(() => {
    editing.confirmImport();
    addToast(TOAST_MESSAGES.importSuccess, 'success');
  }, [editing.confirmImport, addToast]);

  // ─── ゴミ箱（復元） ───
  const [showTrashModal, setShowTrashModal] = useState(false);

  // 削除確定 → ゴミ箱へ退避し、Undoボタン付きトーストを表示
  const handleDeleteConfirmWithToast = useCallback(() => {
    const trashed = editing.confirmDelete();
    if (!trashed) return;
    const message = trashed.kind === 'document'
      ? `「${trashed.document.name}」を削除しました`
      : `カテゴリ「${trashed.category.name}」を削除しました`;
    addToast(message, 'info', {
      action: { label: UNDO_LABEL, onClick: () => editing.restoreFromTrash(trashed.trashId) },
      duration: 6000,
    });
  }, [editing.confirmDelete, editing.restoreFromTrash, addToast]);

  const handleRestoreFromTrash = useCallback((trashId: string) => {
    editing.restoreFromTrash(trashId);
    addToast(TOAST_MESSAGES.restoreSuccess, 'success');
  }, [editing.restoreFromTrash, addToast]);

  const handleRestoreAll = useCallback(() => {
    editing.restoreAllFromTrash();
    addToast(TOAST_MESSAGES.restoreAllSuccess, 'success');
  }, [editing.restoreAllFromTrash, addToast]);

  const handleClearTrash = useCallback(() => {
    editing.clearTrash();
    addToast(TOAST_MESSAGES.trashEmptied, 'info');
  }, [editing.clearTrash, addToast]);

  const handleCompanySwitched = useCallback((next: CompanyInfo) => {
    addToast(TOAST_MESSAGES.companySwitched(next.name), 'info');
  }, [addToast]);

  // ─── 書類追加/編集モーダル ───
  // editingDoc は { categoryId, docId } — 編集モーダル
  // addingToCategoryId — 追加モーダル

  const editingDocData = useMemo(() => {
    if (!editing.editingDoc) return null;
    const cat = documentList.find(c => c.id === editing.editingDoc?.categoryId);
    const doc = cat?.documents.find(d => d.id === editing.editingDoc?.docId);
    return doc ?? null;
  }, [editing.editingDoc, documentList]);

  const handleAddDocSave = useCallback((values: { name: string; description: string; howToGet: string }) => {
    if (editing.addingToCategoryId) {
      editing.handleAddDocument(editing.addingToCategoryId, values.name, values.description, values.howToGet);
      addToast(TOAST_MESSAGES.documentAdded, 'success');
    }
  }, [editing.addingToCategoryId, editing.handleAddDocument, addToast]);

  const handleEditDocSave = useCallback((values: { name: string; description: string; howToGet: string }) => {
    if (editing.editingDoc) {
      editing.handleUpdateFields(editing.editingDoc.categoryId, editing.editingDoc.docId, values);
      editing.closeEditModal();
    }
  }, [editing.editingDoc, editing.handleUpdateFields, editing.closeEditModal]);

  const printProps = {
    documentList, isTwoColumnPrint: compactPrint, hideSubmittedInPrint, currentDate,
    personInCharge, clientName, deceasedName, docListType, targetYear,
  };

  return (
    <div className="w-full animate-fade-in">
      {/* ヘッダーツールバー */}
      <EditToolbar
        docListType={docListType}
        onDocListTypeChange={(type) => { setSelectedCategoryId(null); setQuery(''); setPendingOnly(false); handleDocListTypeChange(type); }}
        targetYear={targetYear}
        onTargetYearChange={handleTargetYearChange}
        clientName={clientName}
        onClientNameChange={setClientName}
        deceasedName={deceasedName}
        onDeceasedNameChange={setDeceasedName}
        personInCharge={personInCharge}
        onPersonInChargeChange={setPersonInCharge}
        onExpandAll={(expand) => { setSelectedCategoryId('all'); setQuery(''); setPendingOnly(false); editing.handleExpandAll(expand); }}
        onShowResetDialog={() => editing.setShowResetDialog(true)}
        onJsonExport={handleJsonExportWithToast}
        onFileSelect={editing.handleFileSelect}
        onPrint={() => setShowListPreview(true)}
        onOpenAcquisitionGuides={() => setShowAcquisitionGuideSelector(true)}
        onExcelExport={handleExcelExportWithLoading}
        hideSubmittedInPrint={hideSubmittedInPrint}
        toggleHideSubmitted={toggleHideSubmitted}
        isExporting={isExporting}
        trashCount={trash.length}
        onOpenTrash={() => setShowTrashModal(true)}
        onCompanySwitched={handleCompanySwitched}
      />
      <div className="no-print mx-auto flex max-w-7xl flex-wrap items-center justify-end gap-2 px-4 pt-2 text-xs text-slate-600 dark:text-slate-300 md:px-8">
        {/* 会社名は見出し行の「会社」欄に出すので、ここは印刷の欄外に載る連絡先だけ */}
        <span className="text-slate-500 dark:text-slate-400">印刷の連絡先（会社情報から自動）</span><span>{getFullAddress(company)}</span>{company.phone && <span>{getContactLine(company)}</span>}
      </div>

      {/* ツールバー（max-w-7xl）と左右を揃える */}
      <div className="max-w-7xl mx-auto p-4 md:px-8 md:py-6 print:hidden">
        {/* カテゴリリスト（画面表示のみ、印刷非表示） */}
        <div className={`no-print ${documentList.length > 0 ? 'lg:grid lg:grid-cols-[250px_minmax(0,1fr)] lg:items-start lg:gap-5' : ''}`}>
          {documentList.length > 0 ? (
            <CategoryTabs categories={documentList} selectedId={activeCategoryId} onSelect={setSelectedCategoryId} id={categoryTabsId} />
          ) : null}
          <div className="min-w-0">
            {documentList.length > 0 && <div className="mb-4 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex min-h-11 min-w-48 flex-1 items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 focus-within:ring-2 focus-within:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800">
                  <Search size={18} className="shrink-0 text-slate-500" aria-hidden="true" />
                  <input type="search" aria-label="書類を検索" placeholder="書類名・取得方法・個別名で検索" className="w-full min-w-0 bg-transparent py-2 text-sm outline-none" value={query}
                    onChange={event => { setQuery(event.target.value); if (event.target.value.trim()) setSelectedCategoryId('all'); }} />
                </label>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-emerald-700" checked={pendingOnly} onChange={event => { setPendingOnly(event.target.checked); if (event.target.checked) setSelectedCategoryId('all'); }} />未提出の書類だけ表示</label>
                {filtering && <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" onClick={() => { setQuery(''); setPendingOnly(false); }}><X size={16} />解除</button>}
              </div>
              {filtering && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300" role="status">{visibleCount}件表示中　検索・絞り込みは画面表示にのみ適用されます。</p>}
            </div>}
          {/* 空状態 */}
          {documentList.length === 0 ? (
            <EmptyState />
          ) : (
            <DndContext
              id={dndId}
              sensors={dnd.sensors}
              collisionDetection={closestCenter}
              onDragStart={dnd.handleDragStart}
              onDragEnd={dnd.handleDragEnd}
            >
              <SortableContext
                items={documentList.map((c) => `category-${c.id}`)}
                strategy={verticalListSortingStrategy}
              >
                <div id={`${categoryTabsId}-panel`} role="tabpanel" aria-labelledby={`${categoryTabsId}-tab-${activeCategoryId}`} tabIndex={0} className="space-y-4">
                  {filtering && visibleCategories.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">条件に一致する書類がありません。</p>}
                  {visibleCategories.map(({ category, documents }) => (
                    <SortableCategoryCard
                      key={category.id}
                      category={category}
                      categoryNumber={documentList.indexOf(category) + 1}
                      focused={activeCategoryId !== 'all' || filtering}
                      editState={editing.categoryEditState}
                      handlers={editing.categoryHandlers}
                      toggleAll={editing.docHandlers.toggleAll}
                    >
                      <div className="px-2 sm:px-3">
                        {/* 書類リスト */}
                        <SortableContext
                          items={documents.map(({ doc }) => doc.id)}
                          strategy={verticalListSortingStrategy}
                        >
                          <ul className="divide-y divide-slate-100 dark:divide-slate-700/80">
                            {documents.map(({ doc, index }) => (
                              <SortableDocumentItem
                                key={doc.id}
                                doc={doc}
                                categoryId={category.id}
                                docNumber={`${index + 1}`}
                                disableSorting={filtering}
                                docHandlers={editing.docHandlers}
                                subItemEditState={editing.subItemEditState}
                                subItemHandlers={editing.subItemHandlers}
                                onOpenAcquisitionGuide={docListType === 'inheritance-tax' ? openSingleAcquisitionGuide : undefined}
                              />
                            ))}
                          </ul>
                        </SortableContext>

                        {/* 書類追加ボタン */}
                        <button
                          onClick={() => editing.setAddingToCategoryId(category.id)}
                          className="my-2 inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm font-medium text-emerald-800 transition-colors hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/50"
                          aria-label={`${category.name}に書類を追加`}
                        >
                          <Plus className="w-4 h-4 mr-1" aria-hidden="true" />
                          書類を追加
                        </button>
                      </div>
                    </SortableCategoryCard>
                  ))}

                  {/* カテゴリ追加 */}
                  <AddCategoryForm
                    isAdding={editing.isAddingCategory}
                    setIsAdding={editing.setIsAddingCategory}
                    name={editing.newCategoryName}
                    setName={editing.setNewCategoryName}
                    onAdd={editing.handleAddCategory}
                    onCancel={editing.cancelAddCategory}
                  />
                </div>
              </SortableContext>

              {/* ドラッグオーバーレイ */}
              <DragOverlay>
                {dnd.isDraggingCategory && dnd.activeId && dnd.activeCategory ? (
                  <CategoryDragOverlay category={dnd.activeCategory} categoryNumber={dragOverlayCatNumber} />
                ) : dnd.activeId && dnd.activeDocument ? (
                  <DragOverlayItem doc={dnd.activeDocument} docNumber={dragOverlayDocNumber} />
                ) : null}
              </DragOverlay>
            </DndContext>
          )}

          {/* フッター */}
          <div className="mt-8 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              ※チェックを入れると提出済み（取り消し線）になります
            </p>
          </div>
          </div>
        </div>
      </div>

      {/* 印刷専用セクション */}
      {printOutput === 'list' ? <PrintSection {...printProps} /> : <SelectedAcquisitionGuidePrint
        selectedIds={selectedAcquisitionGuideIds}
        currentDate={currentDate}
        clientName={clientName}
        deceasedName={deceasedName}
        personInCharge={personInCharge}
        imageUrls={Object.fromEntries(acquisitionGuideImages.map((image) => [image.guideId, image.contentUrl]))}
      />}

      {showListPreview && <div className="no-print">
        <DialogOverlay labelledBy="customer-print-title" onClose={() => setShowListPreview(false)} maxWidth="w-[calc(100vw-2rem)] max-w-[1200px]">
          <div className="flex max-h-[84vh] flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div><h2 id="customer-print-title" className="text-xl font-bold">お客様向け書類リストの確認</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">A4横の原稿です。ページ数・区切りは印刷／PDF保存で確認できます。</p></div>
              <button className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="閉じる" onClick={() => setShowListPreview(false)}><X size={20} /></button>
            </div>
            <div className="flex flex-wrap items-end gap-3 text-sm">
              <label className="font-bold">印刷対象
                <select className="mt-1 block min-h-10 rounded-lg border border-slate-300 bg-white px-3 dark:bg-slate-900" value={hideSubmittedInPrint ? 'remaining' : 'all'} onChange={event => { if (hideSubmittedInPrint !== (event.target.value === 'remaining')) toggleHideSubmitted(); }}>
                  <option value="all">すべての対象書類</option><option value="remaining">未提出のみ</option>
                </select>
              </label>
              <label className="font-bold">レイアウト
                <select className="mt-1 block min-h-10 rounded-lg border border-slate-300 bg-white px-3 dark:bg-slate-900" value={compactPrint ? 'compact' : 'readable'} onChange={event => setCompactPrint(event.target.value === 'compact')}>
                  <option value="readable">読みやすい（1列）</option><option value="compact">コンパクト（2列）</option>
                </select>
              </label>
              <button className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800" onClick={() => void printAfterRender('list')}><Printer size={17} />印刷／PDF保存</button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: '依頼者名', value: clientName, onChange: setClientName },
                ...(usesDeceasedName(docListType) ? [{ label: '被相続人名', value: deceasedName, onChange: setDeceasedName }] : []),
                { label: '担当者', value: personInCharge, onChange: setPersonInCharge },
              ].map(field => <label key={field.label} className="min-w-0 text-sm font-bold">{field.label}
                <input className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-900" value={field.value} onChange={event => field.onChange(event.target.value)} />
              </label>)}
            </div>
            <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-slate-100 p-4 dark:bg-slate-900" tabIndex={0} aria-label="印刷内容">
              <PrintSection {...printProps} preview />
            </div>
          </div>
        </DialogOverlay>
      </div>}

      {showAcquisitionGuideSelector ? <div className="no-print"><AcquisitionGuideSelectorDialog
        selectedIds={selectedAcquisitionGuideIds}
        recommendedIds={docListType === 'inheritance-tax' ? pendingAcquisitionGuideIds(documentList) : []}
        onSelectedIdsChange={setSelectedAcquisitionGuideIds}
        onClose={closeAcquisitionGuideSelector}
        onPrint={() => { void printSelectedAcquisitionGuides(); }}
        isPreparing={isPreparingGuidePrint}
      /></div> : null}

      {/* 書類追加モーダル */}
      {editing.addingToCategoryId && (
        <DocumentFormModal
          mode="add"
          onSave={handleAddDocSave}
          onClose={editing.cancelAddDocument}
        />
      )}

      {/* 書類編集モーダル */}
      {editing.editingDoc && editingDocData && (
        <DocumentFormModal
          mode="edit"
          initialValues={{
            name: editingDocData.name,
            description: editingDocData.description,
            howToGet: editingDocData.howToGet,
          }}
          onSave={handleEditDocSave}
          onClose={editing.closeEditModal}
        />
      )}

      {/* ダイアログ群 */}
      <Dialogs
        showResetDialog={editing.showResetDialog}
        onResetConfirm={handleResetWithToast}
        onResetCancel={() => editing.setShowResetDialog(false)}
        showImportDialog={editing.showImportDialog}
        importPreview={editing.importPreview}
        onImportConfirm={handleImportWithToast}
        onImportCancel={editing.cancelImport}
        hasDeleteTarget={!!editing.deleteTarget}
        deleteDialogMessage={editing.deleteDialogMessage}
        deleteDialogSubMessage={editing.deleteDialogSubMessage}
        onDeleteConfirm={handleDeleteConfirmWithToast}
        onDeleteCancel={editing.cancelDelete}
        importError={!!editing.importError}
        onDismissImportError={editing.dismissImportError}
      />

      {/* ゴミ箱モーダル */}
      {showTrashModal && (
        <TrashModal
          trash={trash}
          onRestore={handleRestoreFromTrash}
          onRemove={editing.removeFromTrash}
          onRestoreAll={handleRestoreAll}
          onClear={handleClearTrash}
          onClose={() => setShowTrashModal(false)}
        />
      )}

      {/* トースト通知 */}
      <ToastContainer toasts={toasts} removeToast={removeToast} />
    </div>
  );
};
