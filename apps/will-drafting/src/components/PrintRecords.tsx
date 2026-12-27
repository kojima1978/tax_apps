'use client';

import { useEffect, useState } from 'react';
import { api, messageOf } from '@/src/lib/api';
import { dateTimeText, yenText } from '@/src/lib/format';
import { OUTPUTS, PRINTS, type PrintRecord, type PrintRecordSummary } from '@/src/lib/prints';
import { useCase } from './case-context';
import { Section } from './fields';
import { Modal } from './Modal';
import { ClauseText } from './prints/ClauseText';

/** 印刷の控え。いつ・誰が・どんな中身で刷ったかを後から見る */
export function PrintRecords() {
  const { id } = useCase();
  const [records, setRecords] = useState<PrintRecordSummary[]>([]);
  const [shown, setShown] = useState<PrintRecord | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    api<PrintRecordSummary[]>(`/cases/${id}/print-records`).then((list) => { if (active) setRecords(list); }, (failure) => { if (active) setError(messageOf(failure)); });
    return () => { active = false; };
  }, [id]);
  const show = (recordId: string) => {
    setError('');
    api<PrintRecord>(`/cases/${id}/print-records/${recordId}`).then(setShown, (failure) => setError(messageOf(failure)));
  };
  return (
    <Section title="印刷・書き出しの控え">
      {error && <p className="error mb-2">{error}</p>}
      {records.length === 0 ? <p className="hint">まだありません。印刷するか Word で書き出すと、そのときの文案・確認一覧・遺留分の試算を控えに残します。</p> : (
        <div className="draft-record-list" role="table" aria-label="印刷・Wordの控え">
          <div className="draft-record-row draft-record-head" role="row"><span role="columnheader">日時</span><span role="columnheader">書類</span><span role="columnheader">出力</span><span role="columnheader">操作者</span><span role="columnheader">控え</span></div>
          {records.map((record) => (
            <div key={record.id} className="draft-record-row" role="row">
              <span role="cell">{dateTimeText(record.printedAt)}</span><strong role="cell">{PRINTS[record.kind].label}</strong><span role="cell" className="badge">{OUTPUTS[record.output]}</span><span role="cell" className="hint">{record.operatorName || '操作者 未選択'}</span>
              <div role="cell"><button type="button" className="btn btn-small" onClick={() => show(record.id)}>見る</button></div>
            </div>
          ))}
        </div>
      )}
      {shown && <RecordModal record={shown} onClose={() => setShown(null)} />}
    </Section>
  );
}

function RecordModal({ record, onClose }: { record: PrintRecord; onClose: () => void }) {
  const { clauses, checks, heirs, reserve, templates } = record.snapshot;
  const unconfirmed = templates.filter((template) => !template.confirmed).length;
  return (
    <Modal title={`${PRINTS[record.kind].label}の控え（${dateTimeText(record.printedAt)}）`} width={820} onClose={onClose}>
      {unconfirmed > 0 && <p className="notice mb-3">確認が済んでいない定型文を{unconfirmed}件使っていました。</p>}
      <ClauseText clauses={clauses} />
      <h3 className="mb-1 mt-4 font-bold">相続人と遺留分</h3>
      <ul className="ml-5 list-disc">{heirs.map((heir, index) => <li key={index}>{heir.name}　法定相続分 {heir.share}　遺留分 {heir.reserve}</li>)}</ul>
      {reserve.blockers.length > 0 ? <p className="hint">遺留分の不足額は計算できていませんでした（{reserve.blockers.join('、')}）。</p>
        : <ul className="ml-5 list-disc">{reserve.rows.filter((row) => row.shortage > 0).map((row, index) => <li key={index}>{row.name}　不足額 {yenText(row.shortage)}</li>)}</ul>}
      <h3 className="mb-1 mt-4 font-bold">確認一覧</h3>
      {checks.length === 0 ? <p>なし</p> : <ul className="ml-5 list-disc">{checks.map((item, index) => <li key={index}>［{item.level}］{item.title} ── {item.detail}</li>)}</ul>}
    </Modal>
  );
}
