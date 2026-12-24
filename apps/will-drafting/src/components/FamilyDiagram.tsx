import { formatFraction } from '@/src/lib/fraction';
import { layoutFamily, NODE } from '@/src/lib/family-tree';
import type { HeirResult } from '@/src/lib/heirs';
import type { CaseBody } from '@/src/lib/schema';

const clip = (text: string, max: number) => text.length > max ? `${text.slice(0, max - 1)}…` : text;

/** 相続関係図。画面と説明資料で同じものを使う。相続人は太枠 */
export function FamilyDiagram({ body, heirs, maxWidth }: { body: CaseBody; heirs: HeirResult; maxWidth?: string }) {
  const tree = layoutFamily(body);
  const byId = new Map(heirs.heirs.map((heir) => [heir.personId, heir]));
  return (
    <svg viewBox={`-2 -2 ${tree.width + 4} ${tree.height + 4}`} style={{ width: tree.width + 4, maxWidth: maxWidth ?? '100%', height: 'auto' }} role="img" aria-label="相続関係図" fontFamily="inherit">
      {tree.lines.map((line, index) => line.double
        ? [-2, 2].map((shift) => <line key={`${index}${shift}`} x1={line.points[0][0]} y1={line.points[0][1] + shift} x2={line.points[1][0]} y2={line.points[1][1] + shift} stroke="#334155" />)
        : <polyline key={index} points={line.points.map((point) => point.join(',')).join(' ')} fill="none" stroke="#334155" />)}
      {tree.nodes.map(({ id, person, x, y }) => {
        const heir = byId.get(id);
        const name = person ? person.name : body.testator.name;
        const status = !person ? '遺言者' : [person.relationLabel || '続柄未入力', person.deceased ? '死亡' : '', person.excluded ? '欠格・廃除' : '', heir ? formatFraction(heir.share) : ''].filter(Boolean).join('・');
        return (
          <g key={id}>
            <rect x={x} y={y} width={NODE.width} height={NODE.height} rx={4} fill="#fff" stroke={person?.deceased ? '#94a3b8' : '#0f172a'} strokeWidth={!person || heir ? 2 : 1} strokeDasharray={person?.deceased ? '4 3' : undefined} />
            <text x={x + NODE.width / 2} y={y + 20} textAnchor="middle" fontSize={13} fontWeight={600} fill="#0f172a">{clip(name || '氏名未入力', 9)}</text>
            <text x={x + NODE.width / 2} y={y + 37} textAnchor="middle" fontSize={11} fill="#334155">{clip(status, 11)}</text>
          </g>
        );
      })}
    </svg>
  );
}
