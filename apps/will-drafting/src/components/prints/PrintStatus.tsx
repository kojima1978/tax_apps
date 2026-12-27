import type { Composition } from '@/src/lib/compose';
import { statusMarks } from '@/src/lib/print-content';
import { useCase } from '../case-context';

/** 財産目録以外の紙面に出す、まだ済んでいないことの印 */
export function PrintStatus({ composition }: { composition: Composition }) {
  const { checks } = useCase();
  return <p className="mb-2 text-right text-[9pt]">{statusMarks(composition, checks)}</p>;
}

/** 日付・住所・氏名・押印の欄 */
export function SignatureLines({ rows }: { rows: [label: string, value: string][] }) {
  return (
    <div className="signature-lines clause-lead mt-8 ml-auto w-[110mm]">
      {rows.map(([label, value]) => (
        <p key={label} className="flex min-h-[9mm] items-end border-b border-black pb-0.5"><span className="w-[22mm]">{label}</span><span className="flex-1">{value}</span>{label === '氏名' && <span>㊞</span>}</p>
      ))}
    </div>
  );
}
