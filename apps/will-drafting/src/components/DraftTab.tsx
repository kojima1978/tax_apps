'use client';

import { useMemo, useState } from 'react';
import { api, messageOf } from '@/src/lib/api';
import { countByLevel } from '@/src/lib/checks';
import { composeWill, SECTIONS, type ComposedClause, type Composition } from '@/src/lib/compose';
import { draftPageStyle } from '@/src/lib/draft-page';
import { exportFileName } from '@/src/lib/export-filename';
import { PRINT_KINDS, PRINTS, type PrintKind, type PrintOutput } from '@/src/lib/prints';
import { AiReview } from './AiReview';
import { useCase } from './case-context';
import { NumberField, Section, TextField } from './fields';
import { printAs } from './print-as';
import { PrintRecords } from './PrintRecords';
import { HolographPrint } from './prints/HolographPrint';
import { InventoryPrint } from './prints/InventoryPrint';
import { NotarialPrint } from './prints/NotarialPrint';
import { SummaryPrint } from './prints/SummaryPrint';
import { useView } from './view-switch';
import { WordButton } from './WordButton';

const VIEWS = [
  { value: 'preview' as const, label: '印刷見本' }, { value: 'clauses' as const, label: '条の手直し' },
  { value: 'review' as const, label: 'AIに校正を頼む' }, { value: 'records' as const, label: '印刷の控え' },
];
const PREVIEW_CLASS = { preview: '', clauses: 'preview-beside', review: 'preview-away', records: 'preview-away' };

/** 余白とページ番号。財産目録は法務局の体裁より余裕を取り、余白には何も書かない */
function pageStyle(kind: PrintKind, today: string): string {
  if (kind === 'inventory') return '@page { size: A4 portrait; margin: 15mm 15mm 20mm 25mm; }';
  return draftPageStyle(today);
}

export function DraftTab() {
  const { id, body, templates, today, heirs, reserve, checks, save } = useCase();
  const { view, switcher } = useView('draft', VIEWS, (anchor) => anchor === 'clauses' ? 'clauses' : 'preview');
  const [kind, setKind] = useState<PrintKind>(body.method === 'holograph' ? 'holograph' : 'notarial');
  const [bodyPages, setBodyPages] = useState<number | null>(null);
  const [overflow, setOverflow] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState('');
  const [recordsKey, setRecordsKey] = useState(0);
  const { style, label } = PRINTS[kind];
  const composition = useMemo(() => composeWill(body, templates, style), [body, templates, style]);
  const fixes = countByLevel(checks, 'fix');
  const unconfirmed = composition.usedTemplates.filter((template) => !template.confirmed).length;
  const noInventory = kind === 'inventory' && composition.inventory.length === 0;

  /** 保存してから控えを残す。保存できなければ、印刷も書き出しもしない */
  const keepRecord = async (output: PrintOutput): Promise<boolean> => {
    const expectedUpdatedAt = await save();
    if (expectedUpdatedAt === null) { setError(`保存できていないため、${output === 'print' ? '印刷' : '書き出し'}を止めました。`); return false; }
    await api(`/cases/${id}/print-records`, 'POST', { kind, output, expectedUpdatedAt });
    setRecordsKey((value) => value + 1);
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
      <div className="no-print">
        <Section title="印刷・Word" action={<div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-main" disabled={printing || noInventory} onClick={() => void print()}>この印刷物を印刷する</button>
          <WordButton names={[body.testator.name, label]} disabled={printing || noInventory} onError={setError} build={buildWord} />
        </div>}>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="印刷物">
            {PRINT_KINDS.map((entry) => (
              <label key={entry} className={`btn ${entry === kind ? '!border-teal-700 !bg-teal-50 font-bold' : ''}`}>
                <input type="radio" name="print-kind" className="accent-teal-700" checked={entry === kind} onChange={() => setKind(entry)} />{PRINTS[entry].label}
              </label>
            ))}
          </div>
          {kind === 'inventory' && (
            <div className="mt-3 flex flex-wrap items-end gap-4">
              <NumberField label="手書きした本文の枚数" value={bodyPages} digits={3} unit="枚" min={1} max={99} onChange={setBodyPages} />
              <span className="hint pb-2">入れると、本文からの通しでページ番号を印刷します。空のままなら手書きの欄にします。</span>
            </div>
          )}
          {(fixes > 0 || unconfirmed > 0) && (
            <p className="notice mt-3">
              {[fixes > 0 && `「直す」が${fixes}件残っています`, unconfirmed > 0 && `専門家の確認が済んでいない定型文を${unconfirmed}件使っています`].filter(Boolean).join('。')}。
              {kind === 'inventory' ? '財産目録は遺言書にそのまま添えるため、紙面にはこの印を載せません。中身を確かめてから印刷してください。' : '紙面にもその旨を印刷します。'}
            </p>
          )}
          {kind === 'inventory' && !noInventory && <p className="notice mt-2">A4の白い紙に、片面・倍率100%（「実際のサイズ」）で印刷します。印刷したら、すべてのページに本人が署名・押印します。法務局に預けるときは、ホチキスなどでとじません。</p>}
          {noInventory && <p className="notice mt-3">本文で番号を付けて指す財産が、まだありません。「③ 分け方」で、財産ごとに受け取る人を決めてください。</p>}
          {kind === 'summary' && overflow && <p className="notice mt-3">財産か人が多く、1枚に収まりません。このまま印刷すると2枚以上になります。</p>}
          {error && <p className="error mt-3">{error}</p>}
        </Section>
      </div>
      {switcher}
      <div className={view === 'clauses' ? 'grid items-start gap-4 xl:grid-cols-[minmax(360px,1fr)_auto] print:block' : ''}>
        <div className="no-print min-w-0" hidden={view === 'preview'}>
          <div hidden={view !== 'clauses'}><ClauseList composition={composition} /></div>
          <div hidden={view !== 'review'}><AiReview composition={composition} /></div>
          <div hidden={view !== 'records'}><PrintRecords key={recordsKey} /></div>
        </div>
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

/** 条の一覧と手直し */
function ClauseList({ composition }: { composition: Composition }) {
  const { edit } = useCase();
  const [open, setOpen] = useState<string | null>(null);
  const discard = (key: string) => edit((body) => ({ ...body, overrides: body.overrides.filter((entry) => entry.key !== key) }));
  const revise = (clause: ComposedClause, text: string) => edit((body) => ({
    ...body, overrides: [...body.overrides.filter((entry) => entry.key !== clause.key), { key: clause.key, text, source: clause.generated }],
  }));
  return (
    <Section id="clauses" title="条の一覧と手直し">
      <ul className="divide-y">
        {composition.clauses.map((clause) => (
          <li key={clause.key} className="py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">{clause.number === null ? SECTIONS[clause.section] : `第${clause.number}条　${SECTIONS[clause.section]}`}</span>
              {clause.overridden && <span className="badge !bg-sky-100 !text-sky-900">手直しあり</span>}
              {clause.stale && <span className="badge badge-warn">入力が変わりました</span>}
              <span className="ml-auto flex gap-2">
                {clause.overridden && <button type="button" className="btn btn-small" onClick={() => { if (window.confirm('手直しした文を捨てて、いまの入力から組み立て直します。')) { discard(clause.key); setOpen(null); } }}>組み立て直す</button>}
                {clause.section !== 'message' && <button type="button" className="btn btn-small" aria-expanded={open === clause.key} onClick={() => setOpen(open === clause.key ? null : clause.key)}>{open === clause.key ? '閉じる' : '手直しする'}</button>}
              </span>
            </div>
            {open === clause.key ? (
              <div className="mt-2">
                <TextField label={`${SECTIONS[clause.section]}の文`} hideLabel value={clause.text} rows={4} chars={60} max={5000} onChange={(text) => revise(clause, text)} />
                {clause.items.length > 0 && <p className="hint mt-1">財産の表示は「② 財産」の入力から作ります。ここでは直せません。</p>}
              </div>
            ) : <p className="mt-1 line-clamp-2 text-slate-600">{clause.text}</p>}
            {clause.stale && <p className="notice mt-2">いまの入力から組み立てた文: {clause.generated}</p>}
          </li>
        ))}
      </ul>
      {composition.orphans.map((orphan) => (
        <div key={orphan.key} className="notice mt-2">
          <p>元の条がなくなった手直しです。文案には入りません。</p>
          <p className="my-1 whitespace-pre-wrap">{orphan.text}</p>
          <button type="button" className="btn btn-small btn-danger" onClick={() => { if (window.confirm('この手直しを消します。')) discard(orphan.key); }}>この手直しを消す</button>
        </div>
      ))}
    </Section>
  );
}
