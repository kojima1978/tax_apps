'use client';

import { useRef, useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import { useModalDialog } from '@/hooks/useModalDialog';

interface NewCaseDialogProps {
  onCreate: (input: { name: string; nameKana: string }) => Promise<void>;
  onClose: () => void;
}

const FIELDS = [
  { key: 'name', label: '氏名（必須）', placeholder: '例: 山田　太郎' },
  { key: 'nameKana', label: 'フリガナ', placeholder: '例: ヤマダ　タロウ' },
] as const;

/** 氏名を聞いてから作る。名前の無い空の案件を残さないため。 */
export default function NewCaseDialog({ onCreate, onClose }: NewCaseDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState({ name: '', nameKana: '' });
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useModalDialog(dialogRef, onClose, { initialFocus: '#new-case-name' });

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = input.name.trim();
    if (!name) {
      setError('氏名を入力してください');
      return;
    }
    setIsCreating(true);
    setError(null);
    try {
      await onCreate({ name, nameKana: input.nameKana.trim() });
    } catch {
      setError('お客様の登録に失敗しました。もう一度お試しください。');
      setIsCreating(false);
    }
  };

  return (
    <div className="form-overlay no-print">
      <div ref={dialogRef} tabIndex={-1} className="form-container new-case-dialog" role="dialog" aria-modal="true" aria-labelledby="new-case-title">
        <div className="modal-header">
          <div className="title-with-icon">
            <UserPlus className="icon" />
            <h3 id="new-case-title">お客様を新しく登録</h3>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="閉じる"><X size={20} /></button>
        </div>
        <form onSubmit={handleSubmit} noValidate>
          {FIELDS.map(field => (
            <div key={field.key} className="form-group">
              <label htmlFor={`new-case-${field.key}`}>{field.label}</label>
              <input
                id={`new-case-${field.key}`}
                type="text"
                value={input[field.key]}
                placeholder={field.placeholder}
                maxLength={100}
                autoComplete="off"
                onChange={e => setInput(prev => ({ ...prev, [field.key]: e.target.value }))}
              />
            </div>
          ))}
          <p className="new-case-note">生年月日とご家族は、登録したあと「世帯・家族情報」で入力します。</p>
          {error && <p className="new-case-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="button" className="cancel-btn" onClick={onClose}>キャンセル</button>
            <button type="submit" className="save-btn" disabled={isCreating}>{isCreating ? '登録中...' : '登録して開く'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
