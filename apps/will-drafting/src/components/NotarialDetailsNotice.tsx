import Link from 'next/link';
import { notarialMissingDetails } from '@/src/lib/print-content';
import { useCase } from './case-context';

/** 関係者一覧の空欄を、元の入力欄で確認できるようにする。 */
export function NotarialDetailsNotice({ returnToCheck = false }: { returnToCheck?: boolean } = {}) {
  const { id, body, heirs } = useCase();
  const missing = notarialMissingDetails(body, heirs);
  if (missing.length === 0) return null;
  return (
    <details className="notice mt-3" open={missing.length <= 2}>
      <summary className="font-semibold">関係者一覧に未入力の情報があります（{missing.length}人）</summary>
      <p className="mt-2">わかる範囲で入力すると、関係者一覧に反映されます。</p>
      <ul className="mt-2 divide-y divide-amber-200">
        {missing.map((person) => <li key={person.key} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{person.name}　{person.fields.join('・')}</span><Link className="btn btn-small" href={`/cases/${id}/${person.tab}${returnToCheck ? '?review=consult' : ''}#${person.anchor}`}>入力欄へ</Link></li>)}
      </ul>
    </details>
  );
}
