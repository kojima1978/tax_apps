'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { flushSync } from 'react-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { CHECK_SHEET_TITLE } from '@/src/lib/check-sheet';
import { groupByTitle, LEVELS, type CheckLevel, type CaseTab } from '@/src/lib/checks';
import { CASE_TABS } from '@/src/lib/case-tabs';
import { draftPageStyle } from '@/src/lib/draft-page';
import { exportFileName } from '@/src/lib/export-filename';
import { fractionYen } from '@/src/lib/format';
import type { DebtRule } from '@/src/lib/reserve';
import { useCase } from './case-context';
import { Section } from './fields';
import { NotarialDetailsNotice } from './NotarialDetailsNotice';
import { printAs } from './print-as';
import { CheckListPrint } from './prints/CheckListPrint';
import { CheckSheetPrint } from './prints/CheckSheetPrint';
import { ReserveTable } from './ReserveTable';
import { useView } from './view-switch';
import { WordButton } from './WordButton';

const DEBT_RULE: Record<DebtRule, string> = {
  will: '「債務・葬儀費用を負担する人」の割合で分けています。',
  all: '全財産を受け取る人が、すべて引き継ぐものとしています。',
  ratio: '全財産を渡す割合と同じ割合で分けています。',
  legal: '法定相続分で分けています。',
};
const LEVEL_STYLE: Record<CheckLevel, string> = { fix: 'bg-red-50 text-red-800 border-red-200', consult: 'bg-amber-50 text-amber-900 border-amber-200', expert: 'bg-slate-100 text-slate-700 border-slate-200' };

export function CheckTab() {
  const { id, body, heirs, checks, reserve, today } = useCase();
  const { view, setView, switcher } = useView('check', [{ value: 'list', label: `確認一覧 ${checks.length}件` }, { value: 'reserve', label: '遺留分の試算' }], (anchor) => anchor === 'reserve' ? 'reserve' : 'list');
  const params = useSearchParams();
  const [error, setError] = useState('');
  const [printMode, setPrintMode] = useState<'customer' | 'list'>('customer');
  const [level, setLevel] = useState<CheckLevel>(() => {
    const requested = params.get('level');
    return requested && Object.hasOwn(LEVELS, requested) ? requested as CheckLevel : (Object.keys(LEVELS) as CheckLevel[]).find((entry) => checks.some((item) => item.level === entry)) ?? 'fix';
  });
  const [destination, setDestination] = useState<CaseTab | 'all'>('all');
  const [process, setProcess] = useState(false);
  const names = [body.testator.name, CHECK_SHEET_TITLE].filter(Boolean);
  const counts = Object.fromEntries((Object.keys(LEVELS) as CheckLevel[]).map((entry) => [entry, checks.filter((item) => item.level === entry).length])) as Record<CheckLevel, number>;
  const levelItems = checks.filter((item) => item.level === level);
  const destinations = CASE_TABS.filter(({ tab }) => levelItems.some((item) => item.tab === tab));
  const visibleItems = groupByTitle(levelItems.filter((item) => destination === 'all' || item.tab === destination)).flat();
  const print = (mode: 'customer' | 'list') => {
    flushSync(() => setPrintMode(mode));
    printAs(exportFileName(mode === 'customer' ? names : [body.testator.name, '修正・確認一覧'], 'pdf'));
  };
  const printActions = <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => print('list')}>確認一覧を印刷する</button>
        <button type="button" className="btn btn-main" onClick={() => print('customer')}>確認用の紙を印刷する</button>
        <WordButton names={names} onError={setError} build={async () => (await import('@/src/lib/word')).checkSheetWord(body, heirs, checks, today)} />
      </div>;
  const steps = [
    ['財産の合計', reserve.assetTotal], ['＋ 計算に入れる贈与', reserve.giftTotal], ['－ 債務の合計', reserve.debtTotal], ['＝ 遺留分の計算のもとになる額', reserve.base],
  ] as const;
  return (
    <>
      <style>{draftPageStyle(today)}</style>
      <div className="no-print simple-workspace">
      <div className="asset-overview"><div><h1>内容を確認する</h1><p>入力の抜けや、お客様・専門家に確かめたいことを確認できます。</p></div><div className="asset-total"><span>確認事項</span><strong>{checks.length}件</strong></div></div>
      {switcher}
      <div hidden={view !== 'list'}><Section title="確認一覧" action={view === 'list' ? printActions : undefined}>
        <div className="check-levels" role="group" aria-label="確認事項の種類">
          {(Object.keys(LEVELS) as CheckLevel[]).map((entry) => <button key={entry} type="button" aria-pressed={level === entry} className={`allocation-category check-level-${entry}`} onClick={() => { setLevel(entry); setDestination('all'); }}><span className={`check-level-label ${LEVEL_STYLE[entry]}`}>{LEVELS[entry]}</span><strong>{counts[entry]}件</strong></button>)}
        </div>
        <p className={`check-priority ${counts.fix ? 'check-priority-open' : 'check-priority-done'}`} role="status">
          {counts.fix > 0 ? <><strong>修正が必要な項目が {counts.fix}件あります。</strong>{level !== 'fix' && <button type="button" className="btn btn-small" onClick={() => { setLevel('fix'); setDestination('all'); }}>修正項目を見る</button>}</> : <><CheckCircle2 size={18} aria-hidden /><strong>修正が必要な項目はありません。</strong></>}
        </p>
        {body.method === 'notarial' && <div className="mb-3"><NotarialDetailsNotice returnToCheck /></div>}
        {destinations.length > 1 && <div className="bulk-type-switch mb-3" role="group" aria-label="修正・確認先">
          <button type="button" aria-pressed={destination === 'all'} className="btn" onClick={() => setDestination('all')}>すべて {levelItems.length}件</button>
          {destinations.map(({ tab, label }) => <button type="button" key={tab} aria-pressed={destination === tab} className="btn" onClick={() => setDestination(tab)}>{label.replace(/^[①-⑤] /, '')} {levelItems.filter((item) => item.tab === tab).length}件</button>)}
        </div>}
        {visibleItems.length > 0 ? <div className="check-list" role="table" aria-label="修正・確認事項">
          <div className="check-list-row check-list-head" role="row"><span role="columnheader">確認項目</span><span role="columnheader">内容</span><span role="columnheader">修正・確認先</span></div>
          {visibleItems.map((item) => {
            const target = CASE_TABS.find((entry) => entry.tab === item.tab)?.label ?? '';
            const href = `/cases/${id}/${item.tab}?${new URLSearchParams({ review: item.level, issue: item.id })}#${encodeURIComponent(item.anchor)}`;
            return <div key={`${item.id}-${item.anchor}`} className={`check-list-row check-row-${item.level}`} role="row" data-check-id={item.id}>
              <strong role="cell" className="check-row-title">{item.title}</strong>
              <span role="cell" className="check-row-detail">{item.detail}</span>
              <div role="cell" className="check-row-action">
                {item.tab === 'check' ? <button type="button" className="btn btn-small" onClick={() => { setView('reserve'); requestAnimationFrame(() => document.getElementById('reserve')?.scrollIntoView({ block: 'start' })); }}>試算を見る <ArrowRight size={14} aria-hidden /></button>
                  : <><span className="hint">{target}</span><Link className={`btn btn-small ${item.level === 'fix' ? 'btn-main' : ''}`} href={href} aria-label={`${item.title}：${item.detail} ${item.level === 'fix' ? '修正する' : '確認する'}`}>{item.level === 'fix' ? '修正する' : '確認する'} <ArrowRight size={14} aria-hidden /></Link></>}
              </div>
            </div>;
          })}
        </div> : <p className="asset-empty">{checks.length === 0 ? '確認することはありません。' : 'この区分の確認事項はありません。'}</p>}
        <details className="optional-details mt-3"><summary>印刷する内容について</summary><p className="hint">確認一覧は事務所で修正・確認する項目を印刷します。確認用の紙は、お客様と書類を見ながら確認する家族・財産・相談事項を、チェック欄と書き込み欄つきで印刷します。Word は確認用の紙を書き出します。</p></details>
        {error && <p className="error mt-3">{error}</p>}
      </Section></div>
      <div hidden={view !== 'reserve'}><Section id="reserve" title="遺留分の試算" action={view === 'reserve' ? printActions : undefined}>
        <ReserveTable process={process} />
        <details className="optional-details mt-3" onToggle={(event) => setProcess(event.currentTarget.open)}><summary>計算の内訳を見る</summary>
        <table className="grid-table mb-4"><tbody>{steps.map(([label, value]) => <tr key={label}><td className="sm:min-w-[240px]">{label}</td><td className="num sm:min-w-[150px]">{reserve.blockers.length > 0 && label.startsWith('＝') ? '計算できません' : fractionYen(value)}</td></tr>)}</tbody></table>
        <p className="hint mt-1">不足額 ＝ 遺留分の額 －（受け取る額 ＋ 受けた贈与 ＋ 遺言で決めていない財産の法定相続分）＋ 承継する債務。債務は、{DEBT_RULE[reserve.debtRule]}</p></details>
      </Section></div>
      </div>
      <div className="hidden print:block">{printMode === 'list' ? <CheckListPrint /> : <CheckSheetPrint />}</div>
    </>
  );
}
