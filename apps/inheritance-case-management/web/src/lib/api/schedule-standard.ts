import { apiClient } from './client';
import type { ScheduleStandard, ScheduleWork } from '@/lib/schedule-plan';

/** 会社の標準工程。まだ保存していなければ初期の内容（updatedAt は null） */
export async function getScheduleStandard(): Promise<ScheduleStandard> {
  return apiClient<ScheduleStandard>('/schedule-standard', { cache: 'no-store' });
}

export async function saveScheduleStandard(works: ScheduleWork[], updatedAt: string | null): Promise<ScheduleStandard> {
  return apiClient<ScheduleStandard>('/schedule-standard', {
    method: 'PUT',
    body: JSON.stringify({ works, updatedAt }),
  });
}
