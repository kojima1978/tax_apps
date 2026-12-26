import type { ProgressStep } from '@/types/shared';
import type { ScheduleStep } from './schedule-plan';

/**
 * 新規案件の工程メモ（申告/請求/入金はステータス連動の日付列へ統合済み）。
 * 2回目以降の訪問は「訪問日を追加」で足す。以前の既定（2回目訪問・遺産分割協議完了）が
 * 入っている登録済みの案件は、そのまま残して表示する。
 */
export const DEFAULT_PROGRESS_STEPS: readonly ProgressStep[] = [
  { id: "step-1", name: "初回連絡", date: null },
  { id: "step-2", name: "初回面談", date: null },
] as const;

const VISIT_NAME = /(\d+)回目訪問/;
/** 1回目の訪問にあたる工程。訪問がまだ無いときは、この下に2回目を足す */
const FIRST_MEETING_NAME = "初回面談";

/** お客様用の工程表から写した工程の id。工程表の回の id と対応させ、写し直しても同じ行に重ねる */
const SCHEDULE_STEP_PREFIX = "plan-";
export const scheduleProgressId = (step: Pick<ScheduleStep, "id">): string => SCHEDULE_STEP_PREFIX + step.id;
export const isScheduleProgress = (step: Pick<ProgressStep, "id">): boolean => step.id.startsWith(SCHEDULE_STEP_PREFIX);

const isVisitStep = (step: ProgressStep): boolean => !isScheduleProgress(step) && VISIT_NAME.test(step.name);

/**
 * 工程表の回を工程メモへ写した新しい配列を返す（工程表 → 工程メモの一方向だけ）。
 * - 写したことのある回は、完了日と備考を残して名前だけ直す
 * - 工程表から消えた回は、完了日か備考が入っていれば残し、空なら外す
 * - 手で足した工程・はじめからある工程には触らない。初めて写す回は初回面談の下に入る
 */
export function copyScheduleToProgress(progress: readonly ProgressStep[], schedule: readonly Pick<ScheduleStep, "id" | "title">[]): ProgressStep[] {
  const current = new Map(progress.map((step) => [step.id, step]));
  const planned = schedule.map((step, index): ProgressStep => {
    const id = scheduleProgressId(step);
    const name = `第${index + 1}回 ${step.title.trim()}`.trim();
    return { ...(current.get(id) ?? { id, date: null, memo: "", isDynamic: true }), name };
  });
  const plannedIds = new Set(planned.map((step) => step.id));
  const kept = progress
    .filter((step) => plannedIds.has(step.id) || !isScheduleProgress(step) || step.date || step.memo?.trim())
    // 消えた回の番号は、残った回の番号と紛れるので外す
    .map((step) => (plannedIds.has(step.id) || !isScheduleProgress(step) ? step : { ...step, name: step.name.replace(/^第\d+回 /, "") }));

  // 写した行があった場所へ工程表の順に入れ、増えた回はその最後の行に続ける
  const isPlanned = (step: ProgressStep) => plannedIds.has(step.id);
  const lastPlanned = kept.findLastIndex(isPlanned);
  const anchor = lastPlanned >= 0 ? lastPlanned : kept.findIndex((step) => step.name === FIRST_MEETING_NAME);
  const queue = [...planned];
  const result = kept.flatMap((step, index) => {
    const row = isPlanned(step) ? queue.shift() ?? step : step;
    return index === anchor ? [row, ...queue.splice(0)] : [row];
  });
  return [...result, ...queue];
}

/**
 * 訪問ステップを追加し、新しい配列を返す（訪問がまだ無ければ2回目から）
 */
export function addVisitStep(steps: ProgressStep[], afterIndex: number): ProgressStep[] {
  const newSteps = [...steps];
  let visitCount = 1;
  newSteps.forEach((p) => {
    const match = isVisitStep(p) && p.name.match(VISIT_NAME);
    if (match) {
      const num = parseInt(match[1]);
      if (num > visitCount) visitCount = num;
    }
  });

  const newStep: ProgressStep = {
    id: `step-visit-${Date.now()}`,
    name: `${visitCount + 1}回目訪問`,
    date: null,
    isDynamic: true,
  };

  newSteps.splice(afterIndex + 1, 0, newStep);
  return newSteps;
}

/**
 * 工程を1つ削除した新しい配列を返す。訪問を削除したときは、残りの訪問を番号付けし直す
 */
export function removeProgressStep(steps: ProgressStep[], index: number): ProgressStep[] {
  const newSteps = [...steps];
  const [removed] = newSteps.splice(index, 1);
  if (!isVisitStep(removed)) return newSteps;

  let visitIndex = 0;
  return newSteps.map((p) => {
    if (!isVisitStep(p)) return p;
    visitIndex++;
    return { ...p, name: `${visitIndex + 1}回目訪問` };
  });
}

/**
 * 「訪問日を追加」ボタンを出す位置。最後の訪問の下、訪問がまだ無ければ初回面談の下。
 * どちらも無ければ -1（出さない）
 */
export function getAddVisitIndex(steps: ProgressStep[]): number {
  const lastVisit = steps.findLastIndex(isVisitStep);
  return lastVisit >= 0 ? lastVisit : steps.findIndex((s) => s.name === FIRST_MEETING_NAME);
}
