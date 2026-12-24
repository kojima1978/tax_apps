'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, messageOf } from '@/src/lib/api';
import { allowedTokens, isConfirmed, templateProblem, type ClauseId, type ClauseTemplate } from '@/src/lib/clause-templates';
import { toWareki } from '@/src/lib/dates';
import { dateTimeText } from '@/src/lib/format';
import { AppHeader } from './AppHeader';
import { DateField, Section, TextField } from './fields';
import { Modal } from './Modal';

interface Clauses { current: ClauseTemplate[]; versions: ClauseTemplate[] }

const confirmation = (clause: ClauseTemplate) => isConfirmed(clause) ? `${clause.confirmedTitle} ${clause.confirmedBy}（${toWareki(clause.confirmedOn)}）` : '未確認';

/** 定型文の一覧。直すと新しい版になり、古い版は残る */
export function ClauseMaster() {
  const [data, setData] = useState<Clauses | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<ClauseTemplate | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const load = useCallback(() => api<Clauses>('/clauses').then(setData, (failure) => setError(messageOf(failure))), []);
  useEffect(() => { void load(); }, [load]);
  const pending = data?.current.filter((clause) => !isConfirmed(clause)).length ?? 0;
  return (
    <>
      <AppHeader />
      <main className="mx-auto max-w-[1300px] p-4">
        <Section title="定型文">
          <p className="mb-3">遺言書の文案は、ここの文に名前や財産を差し込んで作ります。文を直すと新しい版になり、全部の案件の文案に使われます。</p>
          {error && <p className="error mb-3">{error}</p>}
          {!data && !error && <p>読み込み中…</p>}
          {pending > 0 && <p className="notice mb-3">弁護士・司法書士などの確認が済んでいない定型文が{pending}件あります。使った印刷物には「定型文 未確認」と印刷します。</p>}
          {data && (
            <div className="overflow-x-auto">
              <table className="grid-table w-full min-w-[900px]">
                <colgroup><col style={{ width: 190 }} /><col /><col style={{ width: 90 }} /><col style={{ width: 60 }} /><col style={{ width: 200 }} /><col style={{ width: 150 }} /></colgroup>
                <thead><tr>{['使うとき', '文', '書籍の頁', '版', '確認', '操作'].map((label) => <th key={label}>{label}</th>)}</tr></thead>
                <tbody>
                  {data.current.map((clause) => (
                    <tr key={clause.id}>
                      <td>{clause.condition}</td><td>{clause.text}</td><td>{clause.bookPage}</td><td className="num">{clause.version}</td>
                      <td className={isConfirmed(clause) ? '' : 'text-amber-800'}>{confirmation(clause)}</td>
                      <td><div className="flex gap-1.5">
                        <button type="button" className="btn btn-small" onClick={() => setEditing(clause)}>直す・確認</button>
                        {clause.version > 1 && <button type="button" className="btn btn-small" onClick={() => setHistory(clause.id)}>履歴</button>}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      </main>
      {editing && <ClauseEditor clause={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />}
      {history && data && (
        <Modal title="定型文の履歴" width={760} onClose={() => setHistory(null)}>
          <ul className="divide-y">
            {data.versions.filter((clause) => clause.id === history).sort((a, b) => b.version - a.version).map((clause) => (
              <li key={clause.version} className="py-2"><p className="hint">第{clause.version}版　{dateTimeText(clause.createdAt)}　{confirmation(clause)}</p><p>{clause.text}</p></li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}

function ClauseEditor({ clause, onClose, onSaved }: { clause: ClauseTemplate; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState({ text: clause.text, bookPage: clause.bookPage, confirmedBy: clause.confirmedBy, confirmedTitle: clause.confirmedTitle, confirmedOn: clause.confirmedOn });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...patch }));
  // 文を変えたら、前の文への確認は引き継がない
  const setText = (text: string) => set({ text, ...(draft.text === clause.text && text !== clause.text ? { confirmedBy: '', confirmedTitle: '', confirmedOn: '' } : {}) });
  const id = clause.id as ClauseId;
  const filled = [draft.confirmedBy, draft.confirmedTitle, draft.confirmedOn].filter(Boolean).length;
  const problem = templateProblem(id, draft.text) ?? (filled > 0 && filled < 3 ? '確認した人・資格・確認日は、3つとも入れてください' : null);
  const unchanged = (Object.keys(draft) as (keyof typeof draft)[]).every((key) => draft[key] === clause[key]);
  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await api(`/clauses/${clause.id}/versions`, 'POST', { ...draft, expectedVersion: clause.version });
      onSaved();
    } catch (failure) {
      setError(messageOf(failure));
      setSaving(false);
    }
  };
  return (
    <Modal title={`定型文: ${clause.condition}`} width={760} onClose={onClose} footer={<button type="button" className="btn btn-main" disabled={saving || unchanged || problem !== null} onClick={() => void save()}>第{clause.version + 1}版として保存</button>}>
      <div className="grid gap-3">
        <TextField label="文" value={draft.text} rows={4} chars={70} max={2000} onChange={setText} />
        <p className="hint">差し込み（消したり名前を変えたりできません）: {allowedTokens(id).map((token) => `{${token}}`).join(' ') || 'なし'}</p>
        <TextField label="書籍の頁" value={draft.bookPage} chars={12} max={50} onChange={(bookPage) => set({ bookPage })} />
        <div className="flex flex-wrap items-start gap-3">
          <TextField label="確認した人" value={draft.confirmedBy} chars={14} max={100} name onChange={(confirmedBy) => set({ confirmedBy })} />
          <TextField label="資格" value={draft.confirmedTitle} chars={10} max={60} list={['弁護士', '司法書士', '公証人']} onChange={(confirmedTitle) => set({ confirmedTitle })} />
          <DateField label="確認日" value={draft.confirmedOn} onChange={(confirmedOn) => set({ confirmedOn })} />
        </div>
        {problem && <p className="notice">{problem}</p>}
        {error && <p className="error">{error}</p>}
      </div>
    </Modal>
  );
}
