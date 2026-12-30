import type { Prisma } from '@prisma/client';
import { DEADLINE_TRACKED_STATUSES } from '@/types/constants';
import { getDeadlineDate } from '@/lib/deadline-utils';
import { todayDate } from './case-date-utils';

function nearDeathDate(target: Date, offset: number): Date {
  const candidate = new Date(target);
  candidate.setUTCMonth(candidate.getUTCMonth() - 10);
  candidate.setUTCDate(candidate.getUTCDate() + offset);
  return candidate;
}

export function buildDeadlineCondition(kind: 'soon' | 'overdue', today = todayDate(), days = 14): Prisma.InheritanceCaseWhereInput {
  const end = new Date(today);
  end.setUTCDate(end.getUTCDate() + days + 1); // Include today and the following 14 days.
  // 月末と休み明けは複数の死亡日が同じ期限になるので、10か月引くだけでは逆算できない。
  // 境目の前後だけ1日ずつ getDeadlineDate で確かめ、当てはまる日を範囲にまとめる。
  // 休み明けへ延びる分（最長は2019年の10連休）を見て、手前は広めに取る。
  const first = nearDeathDate(today, -20);
  const last = nearDeathDate(end, 7);
  const ranges: Prisma.InheritanceCaseWhereInput[] = kind === 'overdue'
    ? [{ dateOfDeath: { lt: first } }]
    : [];
  let start: Date | undefined;
  for (const day = new Date(first); day <= last; day.setUTCDate(day.getUTCDate() + 1)) {
    const due = getDeadlineDate(day);
    const matches = kind === 'overdue' ? due < today : due >= today && due < end;
    if (matches && !start) start = new Date(day);
    if (!matches && start) {
      ranges.push({ dateOfDeath: { gte: start, lt: new Date(day) } });
      start = undefined;
    }
  }
  return {
    // 行の札（isDeadlineTracked）と同じ案件を数える
    status: { in: [...DEADLINE_TRACKED_STATUSES] },
    isUndivided: false,
    OR: ranges,
  };
}
