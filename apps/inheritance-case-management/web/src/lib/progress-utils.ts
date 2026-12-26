import type { ProgressStep } from '@/types/shared';
import { FIRST_MEETING_NAME, scheduleStepTitle, type ScheduleStep } from './schedule-plan';

/**
 * 新規案件の工程メモ（申告/請求/入金はステータス連動の日付列へ統合済み）。
 * 回数は初回連絡を第0回、初回面談を第1回と数える（`progressStepLabel`）。以前の既定
 * （2回目訪問・遺産分割協議完了）が入っている登録済みの案件は、そのまま残して表示する。
 */
export const DEFAULT_PROGRESS_STEPS: readonly ProgressStep[] = [
  { id: "step-1", name: "初回連絡", date: null },
  { id: "step-2", name: FIRST_MEETING_NAME, date: null },
] as const;

const VISIT_NAME = /^(\d+)回目訪問$/;

/** 工程表（お客様用）から写した工程の id。工程表の回の id と対応させ、写し直しても同じ行に重ねる */
const SCHEDULE_STEP_PREFIX = "plan-";
export const scheduleProgressId = (step: Pick<ScheduleStep, "id">): string => SCHEDULE_STEP_PREFIX + step.id;
export const isScheduleProgress = (step: Pick<ProgressStep, "id">): boolean => step.id.startsWith(SCHEDULE_STEP_PREFIX);

/** 手で足した訪問が何回目か。訪問でなければ null */
const visitNumber = (step: ProgressStep): number | null => {
  const match = isScheduleProgress(step) ? null : step.name.match(VISIT_NAME);
  return match ? Number(match[1]) : null;
};

const withoutNumber = (name: string): string => name.replace(/^第\d+回 /, "");

/** 工程表の何回目に当たる工程か。初回面談は第1回、「N回目訪問」は第N回。どの回でもなければ null */
const roundNumber = (step: ProgressStep): number | null =>
  withoutNumber(step.name).startsWith(FIRST_MEETING_NAME) ? 1 : visitNumber(step);

/** 画面に出す名前。登録済みの名前は書き換えず、工程表と同じ「第N回」の形で見せる */
export function progressStepLabel(step: ProgressStep): string {
  if (step.name === "初回連絡") return `第0回 ${step.name}`;
  if (step.name === FIRST_MEETING_NAME) return `第1回 ${step.name}`;
  const visit = visitNumber(step);
  return visit === null ? step.name : `第${visit}回 訪問`;
}

/** 画面に出す名前を「第N回」と内容に分ける。どの回でもなければ round は空文字 */
export function splitRound(label: string): { round: string; title: string } {
  const round = label.match(/^第\d+回(?= )/)?.[0] ?? "";
  return { round, title: label.slice(round.length).trim() };
}

const canMerge = (a: ProgressStep, b: ProgressStep) => !a.date || !b.date || a.date === b.date;
const mergeRecord = (a: ProgressStep, b: ProgressStep): ProgressStep => ({
  ...a,
  date: a.date || b.date,
  memo: [...new Set([a.memo?.trim(), b.memo?.trim()])].filter(Boolean).join("／"),
});

/**
 * 工程表の回を工程メモへ写した新しい配列を返す（工程表 → 工程メモの一方向だけ）。
 * - 写したことのある回は、完了日と備考を残して名前だけ直す
 * - 同じ回に当たる工程（第1回なら初回面談、第2回なら2回目訪問）は、完了日と備考を引き継いで1行にまとめる。
 *   完了日が食い違うときだけ、まとめずに両方残す
 * - 工程表から消えた回は、完了日か備考が入っていれば残し、空なら外す
 * - ほかの工程には触らない。当たる工程が無ければ最後に足す
 */
export function copyScheduleToProgress(progress: readonly ProgressStep[], schedule: readonly Pick<ScheduleStep, "id" | "title">[]): ProgressStep[] {
  const current = new Map(progress.map((step) => [step.id, step]));
  const plannedIds = new Set(schedule.map(scheduleProgressId));
  const mergedIds = new Set<string>();
  const planned = schedule.map((step, index): ProgressStep => {
    const id = scheduleProgressId(step);
    let row = current.get(id) ?? { id, date: null, memo: "", isDynamic: true, name: "" };
    for (const same of progress) {
      if (plannedIds.has(same.id) || roundNumber(same) !== index + 1 || !canMerge(row, same)) continue;
      row = mergeRecord(row, same);
      mergedIds.add(same.id);
    }
    return { ...row, name: `第${index + 1}回 ${scheduleStepTitle(step, index)}`.trim() };
  });

  // 写した行・まとめた行があった場所へ工程表の順に入れ、増えた回はその最後の行に続ける
  const isSlot = (step: ProgressStep) => plannedIds.has(step.id) || mergedIds.has(step.id);
  const lastSlot = progress.findLastIndex(isSlot);
  const queue = [...planned];
  const result = progress.flatMap((step, index) => {
    if (isSlot(step)) return queue.splice(0, index === lastSlot ? queue.length : 1);
    if (!isScheduleProgress(step)) return [step];
    // 消えた回の番号は、残った回の番号と紛れるので外す
    return step.date || step.memo?.trim() ? [{ ...step, name: withoutNumber(step.name) }] : [];
  });
  return [...result, ...queue];
}

/** 工程表を使っていない案件で、次の回の訪問を足した新しい配列を返す（訪問がまだ無ければ第2回から） */
export function addVisitStep(steps: readonly ProgressStep[]): ProgressStep[] {
  const last = Math.max(1, ...steps.map((step) => visitNumber(step) ?? 1));
  const added: ProgressStep = { id: `step-visit-${Date.now()}`, name: `${last + 1}回目訪問`, date: null, isDynamic: true };
  return steps.toSpliced(getLastRoundIndex(steps) + 1, 0, added);
}

/** 工程を1つ削除した新しい配列を返す。訪問を削除したときは、後ろの訪問の番号を1つずつ詰める */
export function removeProgressStep(steps: readonly ProgressStep[], index: number): ProgressStep[] {
  const removed = visitNumber(steps[index]);
  return steps.toSpliced(index, 1).map((step) => {
    const visit = visitNumber(step);
    return removed !== null && visit !== null && visit > removed ? { ...step, name: `${visit - 1}回目訪問` } : step;
  });
}

/** 最後の回の位置（「1回増やす」はこの下に出す）。初回面談も訪問も工程表の回も無ければ -1（出さない） */
export function getLastRoundIndex(steps: readonly ProgressStep[]): number {
  return steps.findLastIndex((step) => isScheduleProgress(step) || roundNumber(step) !== null);
}
