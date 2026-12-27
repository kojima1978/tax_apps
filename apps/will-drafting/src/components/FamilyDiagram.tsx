import { formatFraction } from '@/src/lib/fraction';
import { familyStatus, layoutFamily, NODE, RENUNCIATION_NOTICE, type FamilyTree } from '@/src/lib/family-tree';
import { manualShareNotice, type HeirResult } from '@/src/lib/heirs';
import type { CaseBody } from '@/src/lib/schema';

const clip = (text: string, max: number) => text.length > max ? `${text.slice(0, max - 1)}…` : text;
export const FAMILY_DIAGRAM_LEGEND = '太枠は遺言者・相続人、点線の枠は亡くなった方、破線は親の情報が未登録・未指定、半血は片親が共通、代襲は代襲相続人、分数は法定相続分です。';
export function familyDiagramLegend(body: CaseBody, heirs: HeirResult): string {
  return [FAMILY_DIAGRAM_LEGEND, body.persons.some((person) => person.otherParent) && '前婚等は現在の配偶者との子ではない方。', body.persons.some((person) => person.renounced) && RENUNCIATION_NOTICE, manualShareNotice(heirs), (body.special.fetus || body.persons.some((person) => person.fetus)) && '胎児の出生状況により割合が変わります。'].filter(Boolean).join(' ');
}

/** 相続関係図。画面と説明資料で同じものを使い、代襲と割合を独立した行に表示する。 */
export function FamilyDiagram({ body, heirs, tree = layoutFamily(body), maxWidth, label = '相続関係図' }: { body: CaseBody; heirs: HeirResult; tree?: FamilyTree; maxWidth?: string; label?: string }) {
  const byId = new Map(heirs.heirs.map((heir) => [heir.personId, heir]));
  return (
    <svg viewBox={`-2 -2 ${tree.width + 4} ${tree.height + 4}`} style={{ width: tree.width + 4, maxWidth: maxWidth ?? '100%', height: 'auto' }} role="img" aria-label={label} fontFamily="inherit">
      {tree.lines.map((line, index) => line.double
        ? [-2, 2].map((shift) => <line key={`${index}:${shift}`} x1={line.points[0][0]} y1={line.points[0][1] + shift} x2={line.points[1][0]} y2={line.points[1][1] + shift} stroke="#334155" />)
        : <polyline key={index} data-family={line.family} points={line.points.map((point) => point.join(',')).join(' ')} fill="none" stroke="#334155" strokeWidth={1.25} strokeDasharray={line.dashed ? '5 4' : undefined} />)}
      {tree.nodes.map(({ id, person, x, y, placeholder }) => {
        if (placeholder) return (
          <g key={id} data-placeholder={id}>
            <title>{placeholder}</title>
            <rect x={x} y={y} width={NODE.width} height={NODE.height} rx={4} fill="#f1f5f9" stroke="#64748b" />
            <text x={x + NODE.width / 2} y={y + 36} textAnchor="middle" fontSize={12} fill="#334155">{placeholder}</text>
          </g>
        );
        const heir = byId.get(id);
        const name = (person ? person.name : body.testator.name) || '氏名未入力';
        const relation = person ? person.relationLabel || '続柄未入力' : '遺言者';
        const state = person ? familyStatus(person, body.persons).filter((entry) => !relation.split('・').includes(entry)).join('・') : '';
        const deceased = person?.deceased || person?.simultaneousDeath;
        const share = heir ? `${heir.representing ? person?.dualQualification ? '代襲含む　' : '代襲　' : ''}${formatFraction(heir.share)}` : '';
        const nameLines = name.length <= 10 ? [name] : [name.slice(0, 10), clip(name.slice(10), 10)];
        const represented = heir?.representing ? body.persons.find((entry) => entry.id === heir.representing)?.name : undefined;
        const status = [relation, state].filter(Boolean).join('・');
        const statusLabel = state.length >= 11 ? state : state ? [clip(relation, Math.max(2, 12 - state.length - 1)), state].join('・') : clip(relation, 12);
        return (
          <g key={id} data-person-id={id}>
            <title>{[name, status, share, represented && `${represented}の代襲`].filter(Boolean).join('　')}</title>
            <rect x={x} y={y} width={NODE.width} height={NODE.height} rx={4} fill={deceased ? '#f8fafc' : '#fff'} stroke={deceased ? '#475569' : '#0f172a'} strokeWidth={!person || heir ? 2 : 1} strokeDasharray={deceased ? '4 3' : undefined} />
            {nameLines.map((line, index) => <text key={index} x={x + NODE.width / 2} y={y + (nameLines.length === 1 ? 24 : 16 + index * 14)} textAnchor="middle" fontSize={13} fontWeight={600} fill="#0f172a">{line}</text>)}
            <text x={x + NODE.width / 2} y={y + (share ? 43 : 52)} textAnchor="middle" fontSize={Math.min(11, 132 / Math.max(1, statusLabel.length))} fill="#334155">{statusLabel}</text>
            {share && <text x={x + NODE.width / 2} y={y + 57} textAnchor="middle" fontSize={12} fontWeight={600} fill="#0f172a">{share}</text>}
          </g>
        );
      })}
    </svg>
  );
}
