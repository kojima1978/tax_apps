import { countByLevel } from '@/src/lib/checks';
import type { Composition } from '@/src/lib/compose';
import { useCase } from '../case-context';

/** 財産目録以外の紙面に出す、まだ済んでいないことの印 */
export function PrintStatus({ composition }: { composition: Composition }) {
  const { checks } = useCase();
  const fixes = countByLevel(checks, 'fix');
  const marks = [
    '検討資料（遺言書ではありません）',
    composition.usedTemplates.some((template) => !template.confirmed) && '定型文 未確認',
    fixes > 0 && `直すところが ${fixes}件 残っています`,
  ].filter(Boolean);
  return <p className="mb-2 text-right text-[9pt]">{marks.join('　／　')}</p>;
}

/** 日付・住所・氏名・押印の欄 */
export function SignatureLines({ rows }: { rows: [label: string, value: string][] }) {
  return (
    <div className="clause-lead mt-8 ml-auto w-[110mm]">
      {rows.map(([label, value]) => (
        <p key={label} className="flex min-h-[9mm] items-end border-b border-black pb-0.5"><span className="w-[22mm]">{label}</span><span className="flex-1">{value}</span>{label === '氏名' && <span>㊞</span>}</p>
      ))}
    </div>
  );
}
