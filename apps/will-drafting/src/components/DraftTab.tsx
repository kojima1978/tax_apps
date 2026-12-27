'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api, messageOf } from '@/src/lib/api';
import { countByLevel } from '@/src/lib/checks';
import { composeWill, SECTIONS, type ComposedClause, type Composition } from '@/src/lib/compose';
import { draftPageStyle } from '@/src/lib/draft-page';
import { exportFileName } from '@/src/lib/export-filename';
import { PRINTS, type PrintKind, type PrintOutput } from '@/src/lib/prints';
import { MessageEditor } from './MessageEditor';
import { AiReview } from './AiReview';
import { useCase } from './case-context';
import { NumberField, Section, TextField } from './fields';
import { printAs } from './print-as';
import { PrintRecords } from './PrintRecords';
import { NotarialDetailsNotice } from './NotarialDetailsNotice';
import { HolographPrint } from './prints/HolographPrint';
import { InventoryPrint } from './prints/InventoryPrint';
import { NotarialPrint } from './prints/NotarialPrint';
import { SummaryPrint } from './prints/SummaryPrint';
import { useView } from './view-switch';
import { WordButton } from './WordButton';

const VIEWS = [
  { value: 'preview' as const, label: '印刷見本' }, { value: 'clauses' as const, label: '文案を修正' },
  { value: 'review' as const, label: 'AIに校正を頼む' }, { value: 'records' as const, label: '印刷・Wordの控え' },
];
const PRINT_DESCRIPTIONS: Record<PrintKind, string> = { summary: 'お客様への説明用', holograph: '本文を手書きする際の見本', inventory: '自筆証書に添える財産の一覧', notarial: '公証役場へ渡す文案・関係者一覧・必要書類' };
const PREVIEW_CLASS = { preview: '', clauses: 'preview-away', review: 'preview-away', records: 'preview-away' };

/** 余白とページ番号。財産目録は法務局の体裁より余裕を取り、余白には何も書かない */
function pageStyle(kind: PrintKind, today: string): string {
  if (kind === 'inventory') return '@page { size: A4 portrait; margin: 15mm 15mm 20mm 25mm; }';
  return draftPageStyle(today);
}

export function DraftTab() {
  const { id, body, templates, today, heirs, reserve, checks, save } = useCase();
  const { view, setView } = useView('draft', VIEWS, (anchor) => anchor === 'clauses' || anchor.startsWith('clause-') ? 'clauses' : 'preview');
  const [kind, setKind] = useState<PrintKind>(body.method === 'holograph' ? 'holograph' : 'notarial');
  const [bodyPages, setBodyPages] = useState<number | null>(null);
  const [overflow, setOverflow] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [recordMessage, setRecordMessage] = useState('');
  const [recordsKey, setRecordsKey] = useState(0);
  const { style, label } = PRINTS[kind];
  const composition = useMemo(() => composeWill(body, templates, style), [body, templates, style]);
  const fixes = countByLevel(checks, 'fix');
  const unconfirmed = composition.usedTemplates.filter((template) => !template.confirmed).length;
  const noInventory = kind === 'inventory' && composition.inventory.length === 0;
  const busy = printing || exporting;
  const primaryKind = body.method === 'holograph' ? 'holograph' : 'notarial';
  const orderedKinds: PrintKind[] = body.method === 'holograph' ? ['holograph', 'inventory', 'summary', 'notarial'] : ['notarial', 'summary', 'holograph', 'inventory'];
  const editDraft = () => {
    if (kind === 'summary' || kind === 'inventory') {
      setKind(primaryKind);
      setError('');
      setRecordMessage('');
    }
    setView('clauses');
  };

  /** 保存してから控えを残す。保存できなければ、印刷も書き出しもしない */
  const keepRecord = async (output: PrintOutput): Promise<boolean> => {
    const expectedUpdatedAt = await save();
    if (expectedUpdatedAt === null) { setError(`保存できていないため、${output === 'print' ? '印刷' : '書き出し'}を止めました。`); return false; }
    await api(`/cases/${id}/print-records`, 'POST', { kind, output, expectedUpdatedAt });
    setRecordsKey((value) => value + 1);
    setRecordMessage(`${PRINTS[kind].label}の${output === 'print' ? '印刷操作' : '書き出し操作'}の控えを保存しました。`);
    return true;
  };
  const buildWord = async () => {
    const { printWord } = await import('@/src/lib/word');
    const word = printWord(kind, { body, heirs, reserve, checks, composition, today, bodyPages });
    return await keepRecord('word') ? word : null;
  };
  const print = async () => {
    setPrinting(true);
    setError('');
    try {
      if (await keepRecord('print')) printAs(exportFileName([body.testator.name, label], 'pdf'));
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setPrinting(false);
    }
  };

  return (
    <>
      <style>{pageStyle(kind, today)}</style>
      <div className="no-print simple-workspace">
        <div className="asset-overview"><div><h1>文案と印刷</h1><p>必要な書類を選び、印刷見本を確かめてから出力します。</p></div></div>
        <Section title="出力する書類">
          <div className="print-kind-grid draft-document-options" role="radiogroup" aria-label="印刷物">
            {orderedKinds.map((entry) => (
              <label key={entry} className={`print-kind ${entry === kind ? 'is-selected' : ''}`}>
                <input type="radio" name="print-kind" className="accent-green-800 size-4 shrink-0" checked={entry === kind} disabled={busy} onChange={() => { setKind(entry); setView('preview'); setError(''); setRecordMessage(''); }} /><strong>{PRINTS[entry].label}</strong>
              </label>
            ))}
          </div>
          <div className="draft-output-bar">
            <div className="min-w-0"><span className="hint">選択中の書類</span><strong className="block">{label}</strong><span className="hint block">{PRINT_DESCRIPTIONS[kind]}</span></div>
            <div className="draft-output-actions">
              <button type="button" className="btn btn-main" disabled={busy || noInventory} onClick={() => void print()}>{printing ? '印刷準備中…' : 'この印刷物を印刷する'}</button>
              <WordButton names={[body.testator.name, label]} disabled={printing || noInventory} onError={setError} build={buildWord} onBusyChange={setExporting} />
            </div>
          </div>
          {kind === 'notarial' && <>
            <NotarialDetailsNotice />
            {view === 'preview' && <div className="notarial-preview-nav mt-3" role="group" aria-label="公正証書の印刷見本">
              <span className="hint">書類の確認</span>
              {([{ id: 'notarial-document', label: '文案' }, { id: 'notarial-people', label: '関係者一覧' }, { id: 'notarial-documents', label: '必要書類' }]).map((entry) => <button key={entry.id} type="button" className="btn btn-small" onClick={() => document.getElementById(entry.id)?.scrollIntoView({ block: 'start' })}>{entry.label}を見る ↓</button>)}
            </div>}
          </>}
          {kind === 'inventory' && (
            <details className="optional-details mt-3"><summary>財産目録の設定・印刷時の注意{bodyPages !== null ? `（本文 ${bodyPages}枚）` : '（通し番号は手書き）'}</summary><fieldset disabled={busy} className="flex flex-wrap items-end gap-4">
              <NumberField label="手書きした本文の枚数" value={bodyPages} digits={3} unit="枚" min={1} max={99} onChange={setBodyPages} />
              <span className="hint pb-2">入れると、本文からの通しでページ番号を印刷します。空のままなら手書きの欄にします。</span>
            </fieldset><p className="hint mt-2">A4の白い紙に、片面・倍率100%（「実際のサイズ」）で印刷します。印刷したら、すべてのページに本人が署名・押印します。法務局に預けるときは、ホチキスなどでとじません。</p></details>
          )}
          {(fixes > 0 || unconfirmed > 0) && (
            <p className="notice mt-3">
              {[fixes > 0 && `「直す」が${fixes}件残っています`, unconfirmed > 0 && `専門家の確認が済んでいない定型文を${unconfirmed}件使っています`].filter(Boolean).join('。')}。
              {fixes > 0 && <Link className="btn btn-small mx-2" href={`/cases/${id}/check?level=fix`}>確認一覧へ</Link>}
              {kind === 'inventory' ? '財産目録は遺言書にそのまま添えるため、紙面にはこの印を載せません。中身を確かめてから印刷してください。' : '紙面にもその旨を印刷します。'}
            </p>
          )}
          {noInventory && <p className="notice mt-3">本文で番号を付けて指す財産が、まだありません。<Link className="btn btn-small ml-2" href={`/cases/${id}/allocation`}>分け方を開く</Link></p>}
          {kind === 'summary' && overflow && <p className="notice mt-3">読みやすい文字サイズを保つため、複数ページで印刷します。</p>}
          {error && <p className="error mt-3">{error}</p>}
          {recordMessage && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3" role="status"><span>{recordMessage}</span><button type="button" className="btn btn-small" disabled={busy} onClick={() => setView('records')}>控えを見る</button></div>}
        </Section>
        <div className="draft-view-nav view-switch" role="group" aria-label="表示する区分">
          <button type="button" aria-pressed={view === 'preview'} disabled={busy} onClick={() => setView('preview')}>印刷見本</button>
          <button type="button" aria-pressed={view === 'clauses'} disabled={busy} onClick={editDraft}>文案を修正{composition.clauses.some((clause) => clause.stale) && <span className="badge badge-warn">要確認 {composition.clauses.filter((clause) => clause.stale).length}</span>}</button>
          <button type="button" aria-pressed={view === 'records'} disabled={busy} onClick={() => setView('records')}>印刷・Wordの控え</button>
          <details className="optional-details draft-aux-menu" open={view === 'review' || undefined}><summary>その他の操作</summary><button type="button" className="btn btn-small" disabled={busy} aria-pressed={view === 'review'} onClick={() => setView('review')}>AIに校正を頼む</button></details>
        </div>
      </div>
      <div>
        <div className="no-print simple-workspace min-w-0" hidden={view === 'preview'}>
          <div hidden={view !== 'clauses'}><fieldset disabled={busy} className="min-w-0"><ClauseList composition={composition} onPreview={() => setView('preview')} /></fieldset></div>
          <div hidden={view !== 'review'}><AiReview composition={composition} /></div>
          <div hidden={view !== 'records'}><PrintRecords key={recordsKey} /></div>
        </div>
        {view === 'preview' && <p className="no-print hint mb-2 text-center md:hidden">印刷見本は横にスクロールして確認できます。</p>}
        <div className={`sheet-scroll min-w-0 overflow-x-auto ${PREVIEW_CLASS[view]}`}>
          <div className="sheet-frame mx-auto">
            {kind === 'summary' && <SummaryPrint composition={composition} onOverflow={setOverflow} />}
            {kind === 'holograph' && <HolographPrint composition={composition} />}
            {kind === 'inventory' && <InventoryPrint composition={composition} bodyPages={bodyPages} />}
            {kind === 'notarial' && <NotarialPrint composition={composition} />}
          </div>
        </div>
      </div>
    </>
  );
}

/** 条を一行で確認し、必要な箇所だけ開いて修正する。 */
function ClauseList({ composition, onPreview }: { composition: Composition; onPreview: () => void }) {
  const { id, body, edit, save } = useCase();
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'edited' | 'stale'>('all');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const target = decodeURIComponent(window.location.hash.slice(1));
    if (target.startsWith('clause-')) setOpen(target.slice('clause-'.length));
  }, []);
  const edited = composition.clauses.filter((clause) => clause.overridden).length;
  const stale = composition.clauses.filter((clause) => clause.stale).length;
  const clauses = composition.clauses.filter((clause) => clause.section !== 'message' && (filter === 'all' || open === clause.key || (filter === 'edited' ? clause.overridden : clause.stale)));
  const discard = (key: string) => edit((current) => ({ ...current, overrides: current.overrides.filter((entry) => entry.key !== key) }));
  const revise = (clause: ComposedClause, text: string) => edit((current) => ({
    ...current, overrides: [...current.overrides.filter((entry) => entry.key !== clause.key), { key: clause.key, text, source: clause.generated }],
  }));
  const finish = async () => {
    setSaving(true);
    setError('');
    if (await save() !== null) setOpen((current) => current === open ? null : current);
    else setError('保存できませんでした。入力内容と保存状態を確認してください。');
    setSaving(false);
  };
  const finishButton = <button type="button" className="btn btn-main" disabled={saving} onClick={() => void finish()}>{saving ? '保存中…' : '保存して閉じる'}</button>;
  const show = (key: string) => { setOpen(open === key ? null : key); setError(''); };
  return (
    <Section id="clauses" title="文案の修正" action={<button type="button" className="btn" onClick={onPreview}>印刷見本を確認する</button>}>
      <p className="hint mb-3">修正する条を開いて文章を変更し、保存してください。</p>
      {(edited > 0 || stale > 0 || filter !== 'all') && <div className="bulk-type-switch mb-3" role="group" aria-label="表示する条">
        <button type="button" className="btn" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>すべて</button>
        <button type="button" className="btn" aria-pressed={filter === 'edited'} onClick={() => setFilter('edited')}>手直しあり {edited}件</button>
        <button type="button" className="btn" aria-pressed={filter === 'stale'} onClick={() => setFilter('stale')}>要確認 {stale}件</button>
      </div>}
      <div className="draft-clause-list">
        {clauses.map((clause) => {
          const isOpen = open === clause.key;
          const title = clause.number === null ? SECTIONS[clause.section] : `第${clause.number}条　${SECTIONS[clause.section]}`;
          return <article key={clause.key} id={`clause-${clause.key}`} className={`draft-clause-row ${clause.stale ? 'draft-clause-stale' : ''}`}>
            <div className="draft-clause-line">
              <strong className="draft-clause-title">{title}</strong>
              <span className="draft-clause-summary" title={clause.text}>{clause.text || '文が未入力です'}</span>
              <div className="draft-clause-actions">
                {clause.stale ? <span className="badge badge-warn">入力変更あり</span> : clause.overridden ? <span className="badge !bg-sky-100 !text-sky-900">手直しあり</span> : null}
                <button type="button" className="btn btn-small" aria-expanded={isOpen} onClick={() => show(clause.key)}>{isOpen ? '閉じる' : '修正する'}</button>
              </div>
            </div>
            {isOpen && <div className="draft-clause-editor">
              <TextField label={`${SECTIONS[clause.section]}の文`} hideLabel value={clause.text} rows={5} chars={60} max={5000} onChange={(text) => revise(clause, text)} />
              {clause.items.length > 0 && <p className="hint mt-1">財産の表示は登録内容から作ります。{clause.assetIds.length > 0 && <Link className="underline" href={`/cases/${id}/assets#asset-${clause.assetIds[0]}`}>財産の入力欄へ</Link>}</p>}
              {clause.stale && <div className="notice mt-2"><strong>入力内容から組み立てた文</strong><p className="mt-1 whitespace-pre-wrap">{clause.generated}</p></div>}
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                {clause.overridden && <button type="button" className="btn" onClick={() => { if (window.confirm('手直しした文を捨てて、いまの入力から組み立て直します。')) discard(clause.key); }}>組み立て直す</button>}
                {finishButton}
              </div>
              {error && <p className="error mt-2" role="alert">{error}</p>}
            </div>}
          </article>;
        })}
        {filter === 'all' && <article id="clause-message" className="draft-clause-row">
          <div className="draft-clause-line"><strong className="draft-clause-title">付言事項</strong><span className="draft-clause-summary" title={body.provisions.message.text}>{body.provisions.message.text || '未入力'}</span><div className="draft-clause-actions"><button type="button" className="btn btn-small" aria-expanded={open === 'message'} onClick={() => show('message')}>{open === 'message' ? '閉じる' : body.provisions.message.text ? '修正する' : '入力する'}</button></div></div>
          {open === 'message' && <div className="draft-clause-editor"><MessageEditor /><div className="mt-3 flex justify-end">{finishButton}</div>{error && <p className="error mt-2" role="alert">{error}</p>}</div>}
        </article>}
        {filter !== 'all' && clauses.length === 0 && <p className="asset-empty">この区分の条はありません。</p>}
      </div>
      {composition.orphans.length > 0 && <details className="optional-details mt-3"><summary>元の条がなくなった手直し（{composition.orphans.length}件）</summary>
        {composition.orphans.map((orphan) => <div key={orphan.key} className="notice mt-2"><p>文案には入りません。</p><p className="my-1 whitespace-pre-wrap">{orphan.text}</p><button type="button" className="btn btn-small btn-danger" onClick={() => { if (window.confirm('この手直しを消します。')) discard(orphan.key); }}>この手直しを消す</button></div>)}
      </details>}
    </Section>
  );
}
