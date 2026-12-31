import { useState } from 'react';
import { RotateCcw, Save, Trash2, Check, X } from 'lucide-react';
import type { CategoryOrderPreset } from '@/domain/types';

interface Props {
  /** 現在表示中のカテゴリ順（プリセット保存の対象） */
  currentOrder: string[];
  orderPresets: CategoryOrderPreset[];
  onApplyOrder: (order: string[]) => void;
  onSavePreset: (name: string, order: string[]) => void;
  onDeletePreset: (name: string) => void;
  onResetCategoryOrder: () => void;
  /** カテゴリ順を入れ替え済みか（標準に戻すボタンの出し分け） */
  isCustomCategoryOrder: boolean;
}

export function CategoryOrderBar({
  currentOrder,
  orderPresets,
  onApplyOrder,
  onSavePreset,
  onDeletePreset,
  onResetCategoryOrder,
  isCustomCategoryOrder,
}: Props) {
  const [selected, setSelected] = useState('');
  const [newName, setNewName] = useState<string | null>(null);
  // 削除は誤操作を防ぐため2回押し
  const [pendingDelete, setPendingDelete] = useState(false);

  const handleApply = (name: string) => {
    setSelected(name);
    setPendingDelete(false);
    const preset = orderPresets.find((p) => p.name === name);
    if (preset) onApplyOrder(preset.order);
  };

  const handleSave = () => {
    const name = newName?.trim();
    if (!name) return;
    onSavePreset(name, currentOrder);
    setSelected(name);
    setNewName(null);
  };

  const handleDelete = () => {
    if (!pendingDelete) {
      setPendingDelete(true);
      return;
    }
    onDeletePreset(selected);
    setSelected('');
    setPendingDelete(false);
  };

  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {isCustomCategoryOrder && (
        <button
          onClick={onResetCategoryOrder}
          className="flex items-center gap-1 h-8 px-2 text-xs rounded border border-gray-300 text-gray-700 hover:border-emerald-400 hover:text-emerald-700 cursor-pointer transition-colors"
          title="カテゴリの順序を資産区分順に戻す"
        >
          <RotateCcw size={14} /> 標準の順序に戻す
        </button>
      )}

      {orderPresets.length > 0 && (
        <select
          value={selected}
          onChange={(e) => handleApply(e.target.value)}
          className="h-8 px-2 text-xs rounded border border-gray-300 bg-white text-gray-700 cursor-pointer"
          aria-label="カテゴリ順のプリセットを適用"
        >
          <option value="">プリセットを選択</option>
          {orderPresets.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      {selected && (
        <button
          onClick={handleDelete}
          onBlur={() => setPendingDelete(false)}
          className={`flex items-center gap-1 h-8 px-2 text-xs rounded border cursor-pointer transition-colors ${
            pendingDelete
              ? 'bg-red-600 border-red-600 text-white'
              : 'border-gray-300 text-gray-700 hover:border-red-400 hover:text-red-700'
          }`}
          title={`プリセット「${selected}」を削除`}
        >
          <Trash2 size={14} /> {pendingDelete ? 'もう一度で削除' : '削除'}
        </button>
      )}

      {newName === null ? (
        <button
          onClick={() => setNewName(selected)}
          className="flex items-center gap-1 h-8 px-2 text-xs rounded border border-gray-300 text-gray-700 hover:border-emerald-400 hover:text-emerald-700 cursor-pointer transition-colors"
          title="現在のカテゴリ順に名前を付けて保存"
        >
          <Save size={14} /> 順序を保存
        </button>
      ) : (
        <>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') handleSave();
              if (e.key === 'Escape') setNewName(null);
            }}
            placeholder="プリセット名"
            autoFocus
            className="h-8 px-2 text-xs rounded border border-gray-300 w-32"
            aria-label="カテゴリ順プリセット名"
          />
          <button
            onClick={handleSave}
            disabled={!newName.trim()}
            className="flex items-center gap-1 h-8 px-2 text-xs rounded bg-emerald-700 text-white cursor-pointer transition-colors hover:bg-emerald-800 disabled:bg-gray-300 disabled:cursor-not-allowed"
          >
            <Check size={14} /> 保存
          </button>
          <button
            onClick={() => setNewName(null)}
            className="flex h-8 w-8 items-center justify-center rounded text-gray-500 hover:text-gray-700 cursor-pointer"
            aria-label="保存をキャンセル"
          >
            <X size={14} />
          </button>
        </>
      )}
    </div>
  );
}
