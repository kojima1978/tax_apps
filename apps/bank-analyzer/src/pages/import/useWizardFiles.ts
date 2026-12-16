// 取込ウィザードの全ファイル・全行を1か所で持つ。手順を行き来しても消えない
// （Django 版は手順2・3へ戻るたびに描き直し、直した値と削除した行が元に戻っていた）

import { useCallback, useState } from 'react';
import type { DuplicateMark, DuplicateWarning } from '../../../server/lib/dedup';
import { blankRow, duplicateCheckTarget, type AccountFields, type EditFile, type EditRow } from './wizardRows';

export type DuplicateCheck = { marks: DuplicateMark[]; warning: DuplicateWarning | null };

export type RowPatch = Partial<Pick<EditRow, 'date' | 'description' | 'amountOut' | 'amountIn' | 'balance' | 'category' | 'memo' | 'flagged'>>;

// 重複の判定に効く欄。分類・メモ・付箋を直しても重複の印は消さない
const DEDUP_FIELDS = ['date', 'description', 'amountOut', 'amountIn', 'balance'] as const;

export function patchRow(r: EditRow, patch: RowPatch): EditRow {
  const next: EditRow = { ...r, ...patch };
  if (DEDUP_FIELDS.some((k) => k in patch)) next.dup = null;
  // 日付を手で直したら、まとめて当てた元号の行ではなくなる（まとめて当て直しても上書きしない）
  if ('date' in patch) next.eraFilled = null;
  // 摘要を直したら、読み込み時に計算したアプリ候補は使えない
  if ('description' in patch) next.autoCategory = null;
  // 元のAI・CSV分類に戻した場合は、分類の出どころも元に戻す
  if ('category' in patch) {
    if (!patch.category && r.category) next.previousCategory = r.category;
    if (patch.category) delete next.previousCategory;
    next.categoryOrigin = !patch.category ? 'auto' : patch.category === r.sourceCategory && r.unknownCategory === null ? 'csv' : 'manual';
  }
  // 問題の行は、取引の欄を直したら「直した」として疑いを消す（分類・メモ・付箋だけでは消さない）
  if (DEDUP_FIELDS.some((k) => k in patch) && r.issues.length > 0) {
    next.issues = [];
    next.accepted = false;
  }
  return next;
}

export type PreviewEdit = { patch: RowPatch; position: number; accept: boolean; insert: number };

// キーで対象を特定し、修正・移動・空行追加をまとめて反映する。
export function applyPreviewEdit(rows: EditRow[], key: number, edit: PreviewEdit): EditRow[] {
  const index = rows.findIndex((row) => row.key === key);
  if (index < 0) return rows;
  const result = [...rows];
  const row = patchRow(rows[index]!, edit.patch);
  if (edit.accept && row.issues.length) {
    row.issues = [];
    row.accepted = true;
  }
  result.splice(index, 1);
  result.splice(edit.position, 0, row, ...Array.from({ length: edit.insert }, () => blankRow(row.date)));
  return result;
}

export function useWizardFiles() {
  const [files, setFiles] = useState<EditFile[]>([]);

  const updateFile = useCallback((fileKey: number, update: (f: EditFile) => EditFile) => {
    setFiles((list) => list.map((f) => (f.key === fileKey ? update(f) : f)));
  }, []);

  const setAccount = useCallback(
    (fileKey: number, patch: Partial<AccountFields>) => updateFile(fileKey, (f) => ({
      ...f,
      detected: f.detected && (patch.accountNumber === undefined || patch.accountNumber === f.account.accountNumber),
      account: { ...f.account, ...patch },
    })),
    [updateFile],
  );

  const updateRow = useCallback(
    (fileKey: number, rowKey: number, patch: RowPatch) =>
      updateFile(fileKey, (f) => ({
        ...f,
        rows: f.rows.map((r) => (r.key === rowKey ? patchRow(r, patch) : r)),
      })),
    [updateFile],
  );

  const applyEdit = useCallback(
    (fileKey: number, rowKey: number, edit: PreviewEdit) =>
      updateFile(fileKey, (f) => ({ ...f, rows: applyPreviewEdit(f.rows, rowKey, edit) })),
    [updateFile],
  );

  // CSV の知らない分類名を、全ファイルのその名前の行でまとめて読み替える（'' = 未分類）
  const mapUnknownCategory = useCallback((name: string, category: string) => {
    setFiles((list) =>
      list.map((f) => ({
        ...f,
        rows: f.rows.map((r) => (r.unknownCategory === name ? patchRow(r, { category }) : r)),
      })),
    );
  }, []);

  const deleteRows = useCallback(
    (fileKey: number, rowKeys: ReadonlySet<number>) => updateFile(fileKey, (f) => ({ ...f, rows: f.rows.filter((r) => !rowKeys.has(r.key)) })),
    [updateFile],
  );

  const setExcluded = useCallback(
    (fileKey: number, rowKeys: ReadonlySet<number>, excluded: boolean) =>
      updateFile(fileKey, (f) => ({
        ...f,
        rows: f.rows.map((r) => (rowKeys.has(r.key) ? { ...r, excluded } : r)),
      })),
    [updateFile],
  );

  // 下に1行足す。日付は上の行と同じにする（同じ日の取引を書き足すことが多い）
  const insertBelow = useCallback(
    (fileKey: number, rowKey: number) =>
      updateFile(fileKey, (f) => {
        const i = f.rows.findIndex((r) => r.key === rowKey);
        return { ...f, rows: [...f.rows.slice(0, i + 1), blankRow(f.rows[i]?.date), ...f.rows.slice(i + 1)] };
      }),
    [updateFile],
  );

  const move = useCallback(
    (fileKey: number, rowKey: number, delta: -1 | 1) =>
      updateFile(fileKey, (f) => {
        const i = f.rows.findIndex((r) => r.key === rowKey);
        const j = i + delta;
        if (i < 0 || j < 0 || j >= f.rows.length) return f;
        const rows = [...f.rows];
        [rows[i], rows[j]] = [rows[j]!, rows[i]!];
        return { ...f, rows };
      }),
    [updateFile],
  );

  // POST /cases/:id/import/check の結果を当てる。送ったときと同じ並び（ファイル・行）で返ってくる。
  // 未入力の行・入力エラーの行は送っていない（toDuplicateCheckFile）ので飛ばして数える
  const applyDuplicateCheck = useCallback((results: DuplicateCheck[]) => {
    setFiles((list) =>
      list.map((f, i) => {
        const result = results[i];
        const filled = f.rows.filter(duplicateCheckTarget);
        if (!result || result.marks.length !== filled.length) return f;
        const marks = new Map(filled.map((r, j) => [r.key, result.marks[j]!]));
        return {
          ...f,
          rows: f.rows.map((r) => {
            const m = marks.get(r.key);
            return { ...r, dup: m?.isDuplicate ? (m.dupConfidence ?? 'high') : null };
          }),
        };
      }),
    );
  }, []);

  // 行を末尾に足す（直接入力）
  const appendRows = useCallback(
    (fileKey: number, count: number) =>
      updateFile(fileKey, (f) => ({ ...f, rows: [...f.rows, ...Array.from({ length: count }, () => blankRow())] })),
    [updateFile],
  );

  return { files, setFiles, setAccount, updateRow, applyEdit, mapUnknownCategory, deleteRows, setExcluded, insertBelow, move, applyDuplicateCheck, appendRows };
}

export type WizardFiles = ReturnType<typeof useWizardFiles>;
