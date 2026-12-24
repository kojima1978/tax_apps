'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { activeShares, isWhole } from '@/src/lib/allocation';
import { assetTitle } from '@/src/lib/asset-types';
import { resolveActor, type Composition } from '@/src/lib/compose';
import { formatFraction, frac } from '@/src/lib/fraction';
import { DISPOSITION_MODES, type Portion, type Share } from '@/src/lib/schema';
import { useCase } from '../case-context';
import { FamilyDiagram } from '../FamilyDiagram';
import { ReserveTable } from '../ReserveTable';
import { PrintStatus } from './PrintStatus';

/** A4 縦から上下の余白（14mm・16mm）を引き、端数の分だけ余裕を取った高さ */
const PAGE_HEIGHT_MM = 264;
const MIN_ZOOM = 0.6;

/** 説明資料。中身に合わせて縮め、A4 1枚に収める */
export function SummaryPrint({ composition, onOverflow }: { composition: Composition; onOverflow: (overflow: boolean) => void }) {
  const { body, heirs, checks } = useCase();
  const sheet = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);

  useLayoutEffect(() => {
    const element = sheet.current;
    if (!element) return;
    const limit = PAGE_HEIGHT_MM * 96 / 25.4;
    let next = 1;
    const apply = () => { element.style.zoom = String(next); element.style.width = `calc(178mm / ${next})`; };
    apply();
    while (element.getBoundingClientRect().height > limit && next > MIN_ZOOM) { next = Math.round((next - 0.02) * 100) / 100; apply(); }
    setZoom(next);
    onOverflow(element.getBoundingClientRect().height > limit);
  }, [body, composition, checks, onOverflow]);

  const nameOf = (id: string) => body.persons.find((person) => person.id === id)?.name || '氏名未入力';
  const people = (portions: Portion[]) => portions.map((portion) => `${nameOf(portion.personId)}${portions.length > 1 ? ` ${formatFraction(frac(portion.n, portion.d))}` : ''}`).join('、');
  const reserveOf = (shares: Share[]) => shares.flatMap((share) =>
    share.fallback.kind === 'children' ? [`${nameOf(share.personId)}の子`] : share.fallback.kind === 'persons' ? [people(share.fallback.persons)] : []).join('／');
  const rows = body.dispositions.filter((item) => activeShares(item).length > 0).map((item) => ({
    key: item.id,
    what: isWhole(item) ? { residue: 'その他の財産すべて', all: '財産すべて', ratio: '財産すべて（割合で）' }[item.mode as 'residue' | 'all' | 'ratio']
      : `${item.assetIds.flatMap((id) => { const asset = body.assets.find((entry) => entry.id === id); return asset ? [assetTitle(asset)] : []; }).join('、')}${item.mode === 'liquidate' ? `（${DISPOSITION_MODES.liquidate}）` : ''}`,
    who: people(activeShares(item)),
    next: reserveOf(activeShares(item)),
  }));
  const { residence, executor, rites } = body.provisions;
  const others = [
    residence.enabled && residence.personId && `配偶者居住権を ${nameOf(residence.personId)} に`,
    executor.primary && `遺言執行者: ${resolveActor(body, executor.primary).name || '氏名未入力'}`,
    rites.personId && `祭祀（お墓・仏壇など）を守る人: ${nameOf(rites.personId)}`,
  ].filter(Boolean);
  const topics = [...new Set(checks.filter((item) => item.level !== 'fix').map((item) => item.title))];
  return (
    <div ref={sheet} className="sheet" style={{ zoom, width: `calc(178mm / ${zoom})` }}>
      <PrintStatus composition={composition} />
      <h1>遺言内容の説明資料</h1>
      <p className="text-[12pt]">{body.testator.name || '氏名未入力'} 様</p>
      <h2>ご家族</h2>
      <div className="flex justify-center"><FamilyDiagram body={body} heirs={heirs} /></div>
      <p className="mt-1 text-[9pt]">太い枠は相続人、分数は法定相続分です。</p>
      <h2>誰に何を渡すか</h2>
      <table>
        <colgroup><col /><col style={{ width: '52mm' }} /><col style={{ width: '46mm' }} /></colgroup>
        <thead><tr><th>財産</th><th>受け取る人</th><th>先に亡くなっていたとき</th></tr></thead>
        <tbody>
          {rows.map((row) => <tr key={row.key}><td>{row.what}</td><td>{row.who}</td><td>{row.next || '決めていない'}</td></tr>)}
          {rows.length === 0 && <tr><td colSpan={3}>まだ決めていません</td></tr>}
        </tbody>
      </table>
      {others.length > 0 && <p className="mt-1">{others.join('　／　')}</p>}
      <h2>遺留分（最低限の取り分）との関係</h2>
      <ReserveTable />
      {topics.length > 0 && <><h2>ご相談したいこと・専門家に確かめること</h2><ul className="ml-5 list-disc">{topics.map((title) => <li key={title}>{title}</li>)}</ul></>}
    </div>
  );
}
