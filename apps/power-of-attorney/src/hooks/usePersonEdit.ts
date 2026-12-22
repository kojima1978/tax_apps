import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { mergeDraft, nameKey, type DraftConflict } from '@/utils/powerOfAttorney/personDraft';

const SAME_NAME_DELAY_MS = 400;

type Options<D, R> = {
  /** 直す相手。無ければ新しく登録する */
  record?: R;
  initial: D;
  toDraft: (record: R) => D;
  create: (draft: D) => Promise<R>;
  update: (id: number, draft: D, version: number) => Promise<R>;
  findSameName: (name: string, excludeId?: number) => Promise<R[]>;
  /** 氏名のほかに直すところがあれば true（文言は各欄が出す） */
  hasError: (draft: D) => boolean;
  onClose: () => void;
  onSaved: (saved: R) => void;
};

/** 409（ほかの画面で変わった）なら、サーバーにある今の内容 */
const conflictRecord = <R>(error: unknown) => {
  const { status, current } = error as { status?: number; current?: R };
  return status === 409 ? current : undefined;
};

/** 被相続人・委任者の登録と編集で共用する、保存・同じ氏名の確認・ほかの画面との食い違いの扱い */
export function usePersonEdit<D extends { name: string }, R extends { id: number; version: number; name: string }>({
  record, initial, toDraft, create, update, findSameName, hasError, onClose, onSaved,
}: Options<D, R>) {
  const [base, setBase] = useState(record);
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const [merged, setMerged] = useState<{ taken: (keyof D)[]; conflicts: DraftConflict<D>[] } | null>(null);
  const [sameName, setSameName] = useState<{ key: string; rows: R[] }>({ key: '', rows: [] });
  const formRef = useRef<HTMLFormElement>(null);
  const { close, markSaved, release } = useDiscardGuard(draft, onClose);

  const key = nameKey(draft.name);
  // 氏名を変えていない編集では、もともといる同姓同名を毎回知らせない
  const needsCheck = key !== '' && key !== nameKey(base?.name ?? '');
  const checked = sameName.key === key;
  const nameMissing = !draft.name.trim();

  useEffect(() => {
    if (!needsCheck || checked) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      // 知らせるだけの確認なので、届かなくても入力は止めない（保存のときにもう一度見る）
      findSameName(draft.name, base?.id).then((rows) => { if (!cancelled) setSameName({ key, rows }); }, () => {});
    }, SAME_NAME_DELAY_MS);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [needsCheck, checked, key, draft.name, base?.id, findSameName]);

  const save = async () => {
    if (saving) return;
    if (nameMissing || hasError(draft)) {
      flushSync(() => setTried(true));
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (needsCheck && !checked) {
        const rows = await findSameName(draft.name, base?.id).catch(() => []);
        setSameName({ key, rows });
        // まだ見せていない同名がいたら一度だけ止める。もう一度押せば保存する
        if (rows.length > 0) return;
      }
      const saved = base ? await update(base.id, draft, base.version) : await create(draft);
      release();
      onSaved(saved);
    } catch (e) {
      const current = conflictRecord<R>(e);
      if (base && current) {
        const latest = toDraft(current);
        const result = mergeDraft(toDraft(base), draft, latest);
        setBase(current);
        setDraft(result.draft);
        markSaved(latest);
        setMerged(result);
      } else {
        setError(e instanceof Error ? e.message : '保存できませんでした');
      }
    } finally {
      setSaving(false);
    }
  };

  return {
    draft,
    set: (patch: Partial<D>) => setDraft((current) => ({ ...current, ...patch })),
    formRef, save, close, saving, error, merged,
    nameMissing: tried && nameMissing,
    sameName: needsCheck && checked ? sameName.rows : [],
  };
}
