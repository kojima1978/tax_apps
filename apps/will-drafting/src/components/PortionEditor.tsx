'use client';

import { addsUpToOne, amountProblem, hasAmounts, ratioShares, shareLabel, totalOf } from '@/src/lib/allocation';
import { setShareAmount, toggleShare, updateDisposition } from '@/src/lib/edit';
import { formatFraction } from '@/src/lib/fraction';
import type { Disposition, Person, Portion, Share } from '@/src/lib/schema';
import { useCase } from './case-context';
import { FractionField, NumberField, SelectField } from './fields';

/** 人を選んで割合を入れる欄。割合の合計が1でなければ知らせる */
export function PortionEditor({ label, persons, value, onChange }: { label: string; persons: Person[]; value: Portion[]; onChange: (value: Portion[]) => void }) {
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {persons.map((person) => {
          const portion = value.find((entry) => entry.personId === person.id);
          return (
            <span key={person.id} className={`inline-flex min-h-9 items-center gap-2 rounded-md border px-2 ${portion ? 'border-teal-600 bg-teal-50' : ''}`}>
              <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" className="size-4 accent-teal-700" checked={portion !== undefined} onChange={() => onChange(toggleShare(value, person.id, (personId) => ({ personId, n: 1, d: 1 })))} />{person.name || '氏名未入力'}</label>
              {portion && <FractionField label={`${label} ${person.name}`} n={portion.n} d={portion.d} onChange={(next) => onChange(value.map((entry) => entry.personId === person.id ? { ...entry, ...next } : entry))} />}
            </span>
          );
        })}
      </div>
      <SumWarning portions={value} />
    </div>
  );
}

export function SumWarning({ portions }: { portions: Pick<Portion, 'n' | 'd'>[] }) {
  return portions.length > 0 && !addsUpToOne(portions) ? <p className="mt-1 text-sm text-amber-800">割合の合計が {formatFraction(totalOf(portions))} です。1にしてください。</p> : null;
}

/** 受け取る人1人分の「どれだけ」。預貯金を2人以上に分けるときだけ、割合と金額を選べる */
export function ShareField({ item, share, name }: { item: Disposition; share: Share; name: string }) {
  const { body, edit } = useCase();
  const several = item.shares.length > 1;
  const deposit = item.mode === 'individual' && item.assetIds.length === 1 && body.assets.find((asset) => asset.id === item.assetIds[0])?.type === 'deposit';
  const amounts = hasAmounts(item);
  // 「残り」が1人なら割合は要らない。合計が1でなくなっているときは直せるように出す
  const fraction = !several ? share.n !== share.d : !amounts || ratioShares(item).length > 1 || share.n !== share.d;
  const setAmount = (amount: number | null) => edit((current) => setShareAmount(current, item.id, share.personId, amount));
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {deposit && several && <SelectField hideLabel label={`${name}の決め方`} className="!h-8 !w-auto !py-0" value={share.amount === null ? 'ratio' : 'amount'}
        options={[{ value: 'ratio', label: amounts ? '残り' : '割合' }, { value: 'amount', label: '金額' }]} onChange={(kind) => setAmount(kind === 'amount' ? 0 : null)} />}
      {share.amount !== null ? <NumberField hideLabel label={`${name}の金額`} className="!h-8 !min-h-0 !px-2" digits={10} value={share.amount || null} max={9_999_999_999_999} onChange={(amount) => setAmount(amount ?? 0)} />
        : fraction ? <FractionField label={`${name}の割合`} n={share.n} d={share.d} onChange={(next) => edit((current) => updateDisposition(current, item.id, { shares: item.shares.map((entry) => entry.personId === share.personId ? { ...entry, ...next } : entry) }))} />
          : !several && <span>{shareLabel(item, share)}</span>}
    </span>
  );
}

/** 割合の合計と、金額での分け方の知らせ */
export function ShareWarning({ item }: { item: Disposition }) {
  const { body } = useCase();
  const problem = amountProblem(item, body.assets.find((asset) => asset.id === item.assetIds[0])?.value ?? null);
  return <>{problem && <p className="mt-1 text-sm text-amber-800">{problem}ため、分けられません。</p>}<SumWarning portions={hasAmounts(item) ? ratioShares(item) : item.shares} /></>;
}
