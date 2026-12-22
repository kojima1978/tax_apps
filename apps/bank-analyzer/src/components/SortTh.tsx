// 押すと並べ替わる表の見出し（取引の表と案件一覧で共通）

import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

export type SortDir = 'asc' | 'desc' | null;

export function SortTh({ label, dir, onSort, className }: { label: string; dir: SortDir; onSort: () => void; className?: string }) {
  const Icon = dir === 'asc' ? ArrowUp : dir === 'desc' ? ArrowDown : ArrowUpDown;
  return (
    <th aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'} className={className}>
      <button type="button" className={`inline-flex items-center gap-1 hover:text-blue-800 ${dir ? 'text-blue-800' : ''}`} onClick={onSort}>
        {label}
        <Icon size={12} aria-hidden="true" />
      </button>
    </th>
  );
}
