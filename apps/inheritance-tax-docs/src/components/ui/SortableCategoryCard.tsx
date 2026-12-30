import { memo } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ChevronDown,
  ChevronRight,
  Check,
  X,
  CheckSquare,
  Square,
  GripVertical,
  Pencil,
  Trash2,
  Ban,
} from 'lucide-react';
import type { EditableCategory } from '@/constants';
import { toCircledNumber } from '@/utils/helpers';
import { handleInlineKeyDown } from './EditableInput';
import { VerticalDivider } from './VerticalDivider';

// ─── カテゴリ編集状態の型 ───

export type CategoryEditState = {
  editingId: string | null;
  editName: string;
  setEditName: (name: string) => void;
  confirm: () => void;
  cancel: () => void;
};

export type CategoryHandlers = {
  toggleExpand: (id: string) => void;
  toggleDisabled: (id: string) => void;
  startEdit: (id: string, name: string) => void;
  remove: (id: string) => void;
};

// モバイルでは44x44pxのタップ領域を確保し、PCでは密度を維持しつつ最低24x24pxを保つ
const touchTargetClass = 'min-w-11 min-h-11 justify-center sm:min-w-8 sm:min-h-8';

// ─── カテゴリ名表示（カード・オーバーレイ共通） ───

const CategoryNameDisplay = ({ category, categoryNumber }: { category: EditableCategory; categoryNumber?: number }) => (
  <h3 className={`font-bold ${category.isDisabled ? 'text-slate-700 dark:text-slate-300' : 'text-slate-800 dark:text-slate-100'}`}>
    {category.isDisabled && <span className="text-slate-700 dark:text-slate-300">【無効】</span>}
    {categoryNumber != null && (
      <span className="mr-1">{toCircledNumber(categoryNumber)}</span>
    )}
    {category.name}
  </h3>
);

// ─── カテゴリ用ソート可能フック ───

const useSortableCategory = (categoryId: string) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: `category-${categoryId}` });

  return {
    setNodeRef,
    style: {
      transform: CSS.Transform.toString(transform),
      transition,
    } as React.CSSProperties,
    isDragging,
    dragHandleProps: { attributes, listeners },
  };
};

// ─── カテゴリカードコンポーネント（ドラッグ対応） ───

type SortableCategoryCardProps = {
  category: EditableCategory;
  categoryNumber: number;
  editState: CategoryEditState;
  handlers: CategoryHandlers;
  toggleAll: (categoryId: string, checked: boolean) => void;
  children: React.ReactNode;
  focused?: boolean;
};

export const SortableCategoryCard = memo(({
  category,
  categoryNumber,
  editState,
  handlers,
  toggleAll,
  children,
  focused = false,
}: SortableCategoryCardProps) => {
  const { setNodeRef, style, isDragging, dragHandleProps } = useSortableCategory(category.id);

  // 進捗計算（除外書類は分母から除く）
  const activeDocs = category.documents.filter((d) => !d.excluded);
  const checkedCount = activeDocs.filter((d) => d.checked).length;
  const totalCount = activeDocs.length;
  const allChecked = totalCount > 0 && checkedCount === totalCount;
  const someChecked = checkedCount > 0 && !allChecked;

  // 無効状態はヘッダー色と【無効】ラベルで表現する。カード全体を opacity で薄めると
  // 内部テキストのコントラストが一律に落ちて WCAG 1.4.3 を満たせなくなるため使わない
  const headerBg = category.isDisabled
    ? 'bg-slate-100 dark:bg-slate-800/50'
    : 'bg-emerald-50/70 dark:bg-emerald-950/30';

  const progressBg = allChecked
    ? 'bg-emerald-500'
    : 'bg-emerald-400 dark:bg-emerald-600';

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden ${isDragging ? 'opacity-50 ring-2 ring-emerald-400' : ''}`}
      role="region"
      aria-label={`カテゴリ: ${category.name}`}
    >
      {/* カテゴリヘッダー */}
      <div
        className={`flex flex-wrap items-center gap-y-2 px-4 py-3 transition-colors ${headerBg}`}
      >
        {/* ドラッグハンドル */}
        {!focused && <button
          {...dragHandleProps.attributes}
          {...dragHandleProps.listeners}
          className={`flex-shrink-0 p-2 mr-1 flex items-center text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing touch-none rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors ${touchTargetClass}`}
          title="ドラッグして並び替え"
          aria-label={`${category.name}カテゴリを並び替え`}
          aria-roledescription="ドラッグ可能なカテゴリ"
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="w-5 h-5" />
        </button>}

        <div
          className={`flex flex-wrap items-center gap-2 flex-1 basis-40 min-w-0 ${focused ? '' : 'cursor-pointer'}`}
          onClick={() => { if (!focused) handlers.toggleExpand(category.id); }}
          onKeyDown={(e) => {
            if (!focused && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              handlers.toggleExpand(category.id);
            }
          }}
          role={focused ? undefined : 'button'}
          tabIndex={focused ? undefined : 0}
          aria-expanded={focused ? undefined : category.isExpanded}
          aria-label={focused ? undefined : `${category.name}を${category.isExpanded ? '折りたたむ' : '展開する'}`}
        >
          {focused ? null : category.isExpanded ? (
            <ChevronDown className="w-5 h-5 text-slate-500 dark:text-slate-400 transition-transform" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-5 h-5 text-slate-500 dark:text-slate-400 transition-transform" aria-hidden="true" />
          )}
          {editState.editingId === category.id ? (
            <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
              <input
                type="text"
                value={editState.editName}
                onChange={(e) => editState.setEditName(e.target.value)}
                className="px-3 py-1 border border-slate-300 dark:border-slate-600 rounded focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold dark:bg-slate-800 dark:text-slate-200"
                autoFocus
                aria-label="カテゴリ名を編集"
                onKeyDown={(e) => handleInlineKeyDown(e, editState.confirm, editState.cancel)}
              />
              <button
                onClick={editState.confirm}
                className="p-1 text-emerald-600 hover:bg-emerald-100 dark:hover:bg-emerald-900 rounded"
                aria-label="編集を確定"
              >
                <Check className="w-5 h-5" />
              </button>
              <button
                onClick={editState.cancel}
                className="p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 rounded"
                aria-label="編集をキャンセル"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <CategoryNameDisplay category={category} categoryNumber={categoryNumber} />
          )}
          {!category.isDisabled && totalCount > 0 && <span className="shrink-0 rounded-full bg-white px-2 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100">{checkedCount}/{totalCount}件 提出済み</span>}
        </div>
        {/* 操作群 — 狭幅では2行目へ回して右寄せ */}
        <div className="flex items-center gap-1 w-full justify-end mt-2 pt-2 border-t border-black/5 dark:border-white/10 sm:gap-2 sm:w-auto sm:mt-0 sm:pt-0 sm:border-t-0">
          {editState.editingId !== category.id && (
            <>
              {/* 無効切り替え */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handlers.toggleDisabled(category.id);
                }}
                className={`px-2 py-1 rounded text-xs font-medium transition-colors flex items-center ${touchTargetClass} ${
                  category.isDisabled
                    ? 'bg-slate-300 dark:bg-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-400 dark:hover:bg-slate-500'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600'
                }`}
                title="無効切り替え"
                aria-label={`${category.name}を${category.isDisabled ? '有効' : '無効'}にする`}
                aria-pressed={category.isDisabled}
              >
                <Ban className="w-3.5 h-3.5" />
              </button>
              {/* 編集 */}
              <button
                onClick={(e) => { e.stopPropagation(); handlers.startEdit(category.id, category.name); }}
                className={`p-1.5 flex items-center text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors ${touchTargetClass}`}
                title="カテゴリ名を編集"
                aria-label={`${category.name}のカテゴリ名を編集`}
              >
                <Pencil className="w-4 h-4" />
              </button>
              {/* 削除 */}
              <button
                onClick={(e) => { e.stopPropagation(); handlers.remove(category.id); }}
                className={`p-1.5 flex items-center text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50 rounded transition-colors ${touchTargetClass}`}
                title="カテゴリを削除"
                aria-label={`${category.name}カテゴリを削除`}
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <VerticalDivider />
            </>
          )}
          {/* 全チェック */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleAll(category.id, !allChecked);
            }}
            className={`flex items-center px-3 py-1 rounded text-sm font-medium transition-colors ${touchTargetClass} ${
              allChecked
                ? 'bg-emerald-600 text-white'
                : someChecked
                ? 'bg-emerald-200 dark:bg-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600'
            }`}
            aria-label={allChecked ? `${category.name}の全済みを解除` : `${category.name}を全て提出済みにする`}
          >
            {allChecked
              ? <CheckSquare className="w-4 h-4" aria-hidden="true" />
              : <Square className="w-4 h-4" aria-hidden="true" />
            }
          </button>
        </div>
      </div>

      {/* 進捗バー */}
      {totalCount > 0 && (
        <div className="h-1 bg-slate-100 dark:bg-slate-700/50">
          <div
            className={`h-full transition-all ${progressBg}`}
            style={{ width: `${(checkedCount / totalCount) * 100}%` }}
          />
        </div>
      )}

      {/* カテゴリコンテンツ */}
      {(focused || category.isExpanded) && children}
    </div>
  );
});
SortableCategoryCard.displayName = 'SortableCategoryCard';

// ─── カテゴリドラッグオーバーレイ ───

export const CategoryDragOverlay = ({ category, categoryNumber }: { category: EditableCategory; categoryNumber?: number }) => (
  <div className="rounded-xl shadow-2xl overflow-hidden bg-white/95 dark:bg-slate-800/95 border border-emerald-300 dark:border-emerald-700">
    <div className="flex items-center gap-3 p-4">
      <GripVertical className="w-5 h-5 text-slate-400" aria-hidden="true" />
      <CategoryNameDisplay category={category} categoryNumber={categoryNumber} />
    </div>
  </div>
);
