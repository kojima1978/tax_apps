'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CHECK_SHEET_TITLE } from '@/src/lib/check-sheet';
import { groupByTitle, LEVELS, type CheckLevel } from '@/src/lib/checks';
import { draftPageStyle } from '@/src/lib/draft-page';
import { exportFileName } from '@/src/lib/export-filename';
import { fractionYen } from '@/src/lib/format';
import type { DebtRule } from '@/src/lib/reserve';
import { useCase } from './case-context';
import { Section } from './fields';
import { printAs } from './print-as';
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
  const [error, setError] = useState('');
  const names = [body.testator.name, CHECK_SHEET_TITLE].filter(Boolean);
  const steps = [
    ['財産の合計', reserve.assetTotal], ['＋ 計算に入れる贈与', reserve.giftTotal], ['－ 債務の合計', reserve.debtTotal], ['＝ 遺留分の計算のもとになる額', reserve.base],
  ] as const;
  return (
    <>
      <style>{draftPageStyle(today)}</style>
      <div className="no-print">
      <Section title="お客様と確認する" action={<div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-main" onClick={() => printAs(exportFileName(names, 'pdf'))}>確認用の紙を印刷する</button>
        <WordButton names={names} onError={setError} build={async () => (await import('@/src/lib/word')).checkSheetWord(body, heirs, checks, today)} />
      </div>}>
        <p className="hint">書類を見ながら確かめる紙です。ご家族と財産の一覧、決めていただくこと、見せていただく書類を、チェック欄と書き込み欄つきで印刷します。割合の合計や文案の言葉など、事務所で直すことは載りません。</p>
        {error && <p className="error mt-3">{error}</p>}
      </Section>
      {switcher}
      <div hidden={view !== 'list'}><Section title={`確認一覧（${checks.length}件）`}>
        {(Object.keys(LEVELS) as CheckLevel[]).map((level) => {
          const items = checks.filter((item) => item.level === level);
          return items.length > 0 && (
            <div key={level} className="mb-4">
              <h3 className="mb-2"><span className={`rounded border px-2 py-0.5 text-sm font-bold ${LEVEL_STYLE[level]}`}>{LEVELS[level]}　{items.length}件</span></h3>
              <ul className="divide-y rounded-md border">{groupByTitle(items).map((group) => (
                <li key={group[0].title} className="px-4 py-2.5">
                  <div className="text-[15px] font-bold">{group[0].title}{group.length > 1 && `（${group.length}件）`}</div>
                  {group.map((item) => (
                    <div key={`${item.id}-${item.anchor}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1">
                      <div className="min-w-0 flex-1 basis-[300px] text-slate-700">{item.detail}</div>
                      {item.tab === 'check'
                        ? <button type="button" className="btn btn-small" onClick={() => setView('reserve')}>試算を見る</button>
                        : <Link className="btn btn-small" href={`/cases/${id}/${item.tab}#${item.anchor}`} aria-label={`${item.title}の欄へ移る`}>欄へ移る</Link>}
                    </div>
                  ))}
                </li>
              ))}</ul>
            </div>
          );
        })}
        {checks.length === 0 && <p>確認することはありません。</p>}
      </Section></div>
      <div hidden={view !== 'reserve'}><Section id="reserve" title="遺留分の試算">
        <table className="grid-table mb-4"><tbody>{steps.map(([label, value]) => <tr key={label}><td className="sm:min-w-[240px]">{label}</td><td className="num sm:min-w-[150px]">{reserve.blockers.length > 0 && label.startsWith('＝') ? '計算できません' : fractionYen(value)}</td></tr>)}</tbody></table>
        <ReserveTable process />
        <p className="hint mt-1">不足額 ＝ 遺留分の額 －（受け取る額 ＋ 受けた贈与 ＋ 遺言で決めていない財産の法定相続分）＋ 承継する債務。債務は、{DEBT_RULE[reserve.debtRule]}</p>
      </Section></div>
      </div>
      <div className="hidden print:block"><CheckSheetPrint /></div>
    </>
  );
}
