'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, API_BASE, messageOf } from '@/src/lib/api';
import { dateTimeText } from '@/src/lib/format';
import { emptyCaseBody, METHODS, STATUSES, type CaseBody, type CaseRecord } from '@/src/lib/schema';
import type { CaseSummary } from '@/src/server/cases';
import { normalizePersonNameSpacing } from '@/src/shared/person-name/personName';
import { normalizeForSearch } from '@/src/shared/staff-directory/assignee';
import { AppHeader } from './AppHeader';
import { TextField } from './fields';
import { Modal } from './Modal';

/** フリガナ順。フリガナの無い案件は、氏名で後ろに並べる */
const byKana = (a: CaseSummary, b: CaseSummary): number =>
  Number(a.kana === '') - Number(b.kana === '') || (a.kana || a.name).localeCompare(b.kana || b.name, 'ja') || a.id.localeCompare(b.id);

export function CaseList() {
  const router = useRouter();
  const [trash, setTrash] = useState(false);
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const [creating, setCreating] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => setCases(await api<CaseSummary[]>(`/cases${trash ? '?deleted=1' : ''}`)), [trash]);
  useEffect(() => { load().catch((error) => setMessage(messageOf(error))); }, [load]);

  const run = async (action: () => Promise<string | void>) => {
    try {
      setMessage((await action()) ?? '');
      await load();
    } catch (error) {
      setMessage(messageOf(error));
    }
  };
  const shown = useMemo(() => {
    const words = query.split(/[\s　]+/).map(normalizeForSearch).filter(Boolean);
    return (cases ?? []).filter((entry) => {
      const text = normalizeForSearch(`${entry.name}${entry.kana}${entry.staffName}`);
      return words.every((word) => text.includes(word));
    }).sort(byKana);
  }, [cases, query]);

  const restore = async (selected: File) => {
    if (!window.confirm(`いまの案件・定型文・印刷の控えを、すべて「${selected.name}」の内容に置き換えます。\n置き換える前の DB は、サーバーに控えます。`)) return;
    await run(async () => {
      let data: unknown;
      try { data = JSON.parse(await selected.text()); } catch { return 'JSON を読み取れません'; }
      const result = await api<{ cases: number; savedAs: string }>('/restore', 'POST', data);
      return `${result.cases}件の案件を戻しました（置き換える前の控え: ${result.savedAs}）`;
    });
  };

  return (
    <>
      <AppHeader />
      <main className="mx-auto max-w-[1100px] p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h1 className="mr-2 text-lg font-bold">{trash ? 'ゴミ箱' : '案件一覧'}</h1>
          <input type="search" aria-label="案件を探す" placeholder="氏名・フリガナ・担当者" className="input w-[240px]" value={query} onChange={(event) => setQuery(event.target.value)} />
          <span className="hint">{cases && `${shown.length}件`}</span>
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => { setCases(null); setMessage(''); setTrash(!trash); }}>{trash ? '案件一覧へ' : 'ゴミ箱'}</button>
            {!trash && <button type="button" className="btn btn-main" onClick={() => setCreating(true)}>新しい案件</button>}
          </div>
        </div>
        {message && <p className="notice mb-3" role="status">{message}</p>}
        <div className="card overflow-x-auto !p-0">
          <table className="grid-table w-full">
            <thead><tr>{['遺言者', '担当者', '方式', '状態', '更新日', '操作'].map((label) => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>
              {shown.map((entry) => (
                <tr key={entry.id}>
                  <td>{trash ? entry.name : <Link href={`/cases/${entry.id}/family`} className="font-medium text-teal-800 hover:underline">{entry.name || '（氏名 未入力）'}</Link>}<div className="hint">{entry.kana}</div></td>
                  <td>{entry.staffName || '未設定'}</td>
                  <td className="whitespace-nowrap">{METHODS[entry.method]}</td>
                  <td className="whitespace-nowrap">{STATUSES[entry.status]}</td>
                  <td className="whitespace-nowrap">{dateTimeText(entry.updatedAt)}</td>
                  <td className="whitespace-nowrap">
                    {trash
                      ? <button type="button" className="btn btn-small" onClick={() => void run(async () => { await api(`/cases/${entry.id}/restore`, 'POST'); return `${entry.name} を一覧へ戻しました`; })}>戻す</button>
                      : <div className="flex gap-1">
                        <button type="button" className="btn btn-small" onClick={() => void run(async () => { await api(`/cases/${entry.id}/copy`, 'POST'); return `${entry.name} を複製しました`; })}>複製</button>
                        <button type="button" className="btn btn-small btn-danger" onClick={() => void run(async () => { await api(`/cases/${entry.id}`, 'DELETE'); return `${entry.name} をゴミ箱へ移しました`; })}>ゴミ箱へ</button>
                      </div>}
                  </td>
                </tr>
              ))}
              {cases && shown.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-slate-500">{query ? '見つかりません' : trash ? 'ゴミ箱は空です' : '案件はまだありません'}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <span className="hint">全案件の控え</span>
          <a className="btn btn-small" href={`${API_BASE}/backup/`}>JSON で書き出す</a>
          <button type="button" className="btn btn-small" onClick={() => file.current?.click()}>JSON から戻す</button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={(event) => {
            const selected = event.target.files?.[0];
            event.target.value = '';
            if (selected) void restore(selected);
          }} />
        </div>
        <p className="hint mt-4">このアプリは下書きと確認を助けるものです。内容の適法性・妥当性は、弁護士などの専門家が確かめてください。</p>
      </main>
      {creating && <NewCase existing={cases ?? []} onClose={() => setCreating(false)} onCreated={(id) => router.push(`/cases/${id}/family`)} />}
    </>
  );
}

const compact = (name: string) => normalizePersonNameSpacing(name).replace(/[\s　]/g, '');

function NewCase({ existing, onClose, onCreated }: { existing: CaseSummary[]; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [kana, setKana] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const same = compact(name) === '' ? [] : existing.filter((entry) => compact(entry.name) === compact(name));
  const create = async () => {
    setBusy(true);
    try {
      const empty = emptyCaseBody();
      const body: CaseBody = { ...empty, testator: { ...empty.testator, name, kana } };
      onCreated((await api<CaseRecord>('/cases', 'POST', body)).id);
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  };
  return (
    <Modal title="新しい案件" onClose={onClose} footer={<button type="submit" form="new-case" className="btn btn-main" disabled={busy || compact(name) === ''}>{same.length > 0 ? '別の方として登録する' : '登録する'}</button>}>
      <form id="new-case" className="flex flex-wrap gap-3" onSubmit={(event) => { event.preventDefault(); if (!busy && compact(name) !== '') void create(); }}>
        <TextField label="遺言者の氏名" required name value={name} onChange={setName} chars={14} max={100} />
        <TextField label="フリガナ" name value={kana} onChange={setKana} chars={14} max={100} />
      </form>
      {same.length > 0 && <div className="notice mt-3">同じ氏名の案件があります: {same.map((entry) => <Link key={entry.id} className="mr-3 underline" href={`/cases/${entry.id}/family`}>{entry.name}（{dateTimeText(entry.updatedAt)}）</Link>)}</div>}
      {error && <p className="error mt-3">{error}</p>}
    </Modal>
  );
}
