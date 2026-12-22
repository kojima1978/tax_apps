import type { ReactNode, RefObject } from 'react';
import { DialogOverlay, dialogCancelButtonClass, dialogPrimaryButtonClass } from '@/components/ui/ConfirmDialog';
import { inputClass } from '@/components/powerOfAttorney/FormFields';

const noticeClass =
  'space-y-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-200';

export const MemoField = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
  <label className="block space-y-1">
    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">メモ</span>
    <textarea className={inputClass} rows={2} value={value} onChange={(e) => onChange(e.target.value)} />
  </label>
);

type Props = {
  titleId: string;
  title: string;
  formRef: RefObject<HTMLFormElement | null>;
  saving: boolean;
  error: string;
  /** 同じ氏名の登録。手がかり（フリガナ・つながり）を添えて並べる */
  sameName: { id: number; name: string; hint: string }[];
  /** ほかの画面の変更を取り込んだ結果 */
  merged: { taken: string[]; conflicts: { label: string; latest: string }[] } | null;
  onSave: () => void;
  onClose: () => void;
  children: ReactNode;
};

/** 被相続人・委任者の登録と編集の枠（知らせと下端のボタンを共用） */
export const PersonEditForm = ({ titleId, title, formRef, saving, error, sameName, merged, onSave, onClose, children }: Props) => (
  <DialogOverlay labelledBy={titleId} onClose={onClose} maxWidth="max-w-lg">
    <form ref={formRef} noValidate className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
      <h3 id={titleId} className="text-lg font-bold text-slate-800 dark:text-slate-100">{title}</h3>
      {children}

      {sameName.length > 0 && (
        <div role="status" className={noticeClass}>
          <p className="font-bold">同じ氏名の登録が{sameName.length}件あります。別の方なら、このまま「保存」を押してください。</p>
          <ul className="list-disc pl-4">
            {sameName.map(({ id, name, hint }) => <li key={id}>{name}{hint && `（${hint}）`}</li>)}
          </ul>
        </div>
      )}
      {merged && (
        <div role="alert" className={noticeClass}>
          <p className="font-bold">ほかの画面で先に直されていたため、まだ保存していません。入力した内容は残しています。確かめて、もう一度「保存」を押してください。</p>
          {merged.taken.length > 0 && <p>ほかの画面の内容に替えた欄：{merged.taken.join('・')}</p>}
          {merged.conflicts.map(({ label, latest }) => (
            <p key={label} className="whitespace-pre-wrap break-words">{label}は、ほかの画面では「{latest || '空欄'}」になっています。保存すると今の入力で上書きします。</p>
          ))}
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}

      <div className="flex justify-end gap-3 pt-1">
        <button type="button" onClick={onClose} className={dialogCancelButtonClass}>キャンセル</button>
        <button type="submit" disabled={saving} className={dialogPrimaryButtonClass}>{saving ? '保存中…' : '保存'}</button>
      </div>
    </form>
  </DialogOverlay>
);
