'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, messageOf } from '@/src/lib/api';
import { buildChecks, type CheckItem } from '@/src/lib/checks';
import { restoreRemoved } from '@/src/lib/edit';
import type { ClauseTemplate } from '@/src/lib/clause-templates';
import { determineHeirs, type HeirResult } from '@/src/lib/heirs';
import { computeReserve, type ReserveResult } from '@/src/lib/reserve';
import type { CaseBody, CaseRecord } from '@/src/lib/schema';
import { jstToday } from '@/src/shared/staff-retirement/retirement';

const AUTOSAVE_MS = 3000;

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';

interface CaseContextValue {
  id: string;
  body: CaseBody;
  updatedAt: string;
  templates: ClauseTemplate[];
  today: string;
  heirs: HeirResult;
  reserve: ReserveResult;
  checks: CheckItem[];
  saveState: SaveState;
  saveError: string;
  edit: (change: (body: CaseBody) => CaseBody) => void;
  /** 消す。直後なら「元に戻す」で取り消せる */
  remove: (label: string, change: (body: CaseBody) => CaseBody) => void;
  /** 最後に消したものの名前（取り消せる間だけ） */
  removed: string;
  undoRemove: () => void;
  forgetRemoved: () => void;
  /** 未保存があれば保存する。保存できたら、いまの版の印を返す */
  save: () => Promise<string | null>;
  reload: () => Promise<void>;
}

const Context = createContext<CaseContextValue | null>(null);
export const useCase = (): CaseContextValue => {
  const value = useContext(Context);
  if (!value) throw new Error('CaseProvider の外では使えない');
  return value;
};

export function CaseProvider({ id, children }: { id: string; children: ReactNode }) {
  const [body, setBody] = useState<CaseBody | null>(null);
  const [templates, setTemplates] = useState<ClauseTemplate[]>([]);
  const [loadError, setLoadError] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState('');
  const [updatedAt, setUpdatedAt] = useState('');
  const [undo, setUndo] = useState<{ label: string; before: CaseBody; after: CaseBody } | null>(null);
  // 保存の途中でも最新を読めるよう、同じ値を ref にも持つ
  const latest = useRef({ body: null as CaseBody | null, saved: '', updatedAt: '', conflict: false });
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const accept = useCallback((record: CaseRecord) => {
    latest.current = { body: record.body, saved: JSON.stringify(record.body), updatedAt: record.updatedAt, conflict: false };
    setBody(record.body);
    setUndo(null);
    setUpdatedAt(record.updatedAt);
    setSaveState('saved');
    setSaveError('');
  }, []);

  const reload = useCallback(async () => {
    await queue.current.catch(() => undefined);
    const [record, clauses] = await Promise.all([api<CaseRecord>(`/cases/${id}`), api<{ current: ClauseTemplate[] }>('/clauses')]);
    if (record.deletedAt) throw new ApiError('この案件はゴミ箱にあります。一覧のゴミ箱から戻してください。', 409, 'deleted');
    setTemplates(clauses.current);
    accept(record);
  }, [accept, id]);

  useEffect(() => { reload().catch((error) => setLoadError(messageOf(error))); }, [reload]);

  const save = useCallback((): Promise<string | null> => {
    // 前の保存が終わってから次を送る（版の印が入れ違わないように）
    const run = queue.current.then(async () => {
      const state = latest.current;
      if (!state.body || state.conflict) return null;
      const sent = JSON.stringify(state.body);
      if (sent === state.saved) return state.updatedAt;
      setSaveState('saving');
      try {
        const record = await api<CaseRecord>(`/cases/${id}`, 'PUT', { expectedUpdatedAt: state.updatedAt, body: state.body });
        state.updatedAt = record.updatedAt;
        state.saved = sent;
        setUpdatedAt(record.updatedAt);
        setSaveState(JSON.stringify(latest.current.body) === sent ? 'saved' : 'dirty');
        setSaveError('');
        return record.updatedAt;
      } catch (error) {
        state.conflict = error instanceof ApiError && error.status === 409;
        setSaveState(state.conflict ? 'conflict' : 'error');
        setSaveError(messageOf(error));
        return null;
      }
    });
    queue.current = run;
    return run;
  }, [id]);

  const edit = useCallback((change: (body: CaseBody) => CaseBody) => {
    const state = latest.current;
    if (!state.body) return;
    const next = change(state.body);
    if (next === state.body) return;
    state.body = next;
    setBody(next);
    if (!state.conflict) setSaveState(JSON.stringify(next) === state.saved ? 'saved' : 'dirty');
  }, []);

  const remove = useCallback((label: string, change: (body: CaseBody) => CaseBody) => {
    const before = latest.current.body;
    edit(change);
    const after = latest.current.body;
    if (before && after && before !== after) setUndo({ label, before, after });
  }, [edit]);
  const undoRemove = useCallback(() => {
    if (undo) edit((current) => restoreRemoved(current, undo.before, undo.after));
    setUndo(null);
  }, [edit, undo]);
  const forgetRemoved = useCallback(() => setUndo(null), []);

  useEffect(() => {
    if (saveState !== 'dirty') return;
    const timer = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [body, saveState, save]);

  // 一覧へ戻るなどで画面が消えるときは、待たずに保存する
  useEffect(() => () => void save(), [save]);
  useEffect(() => {
    if (saveState === 'saved') return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saveState]);

  const value = useMemo((): CaseContextValue | null => {
    if (!body) return null;
    const today = jstToday();
    const heirs = determineHeirs(body);
    const reserve = computeReserve(body, heirs, today);
    return { id, body, updatedAt, templates, today, heirs, reserve, checks: buildChecks({ body, heirs, reserve, templates, today }), saveState, saveError, edit, remove, removed: undo?.label ?? '', undoRemove, forgetRemoved, save, reload };
  }, [id, body, updatedAt, templates, saveState, saveError, edit, remove, undo, undoRemove, forgetRemoved, save, reload]);

  if (!body) return <p className="p-8">{loadError ? <><span className="error">{loadError}</span> <a className="ml-3 underline" href="/will-drafting/">案件一覧へ</a></> : '読み込み中…'}</p>;
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
