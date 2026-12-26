import type { ProgressStep } from '@/types/shared';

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

/**
 * 訪問ステップを追加し、新しい配列を返す（訪問がまだ無ければ2回目から）
 */
export function addVisitStep(steps: ProgressStep[], afterIndex: number): ProgressStep[] {
  const newSteps = [...steps];
  let visitCount = 1;
  newSteps.forEach((p) => {
    const match = p.name.match(VISIT_NAME);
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
 * 訪問ステップを削除し、残りの訪問を再番号付けした新しい配列を返す
 */
export function removeVisitStep(steps: ProgressStep[], index: number): ProgressStep[] {
  const newSteps = [...steps];
  newSteps.splice(index, 1);

  let visitIndex = 0;
  return newSteps.map((p) => {
    if (!VISIT_NAME.test(p.name)) return p;
    visitIndex++;
    return { ...p, name: `${visitIndex + 1}回目訪問` };
  });
}

/**
 * 「訪問日を追加」ボタンを出す位置。最後の訪問の下、訪問がまだ無ければ初回面談の下。
 * どちらも無ければ -1（出さない）
 */
export function getAddVisitIndex(steps: ProgressStep[]): number {
  const lastVisit = steps.findLastIndex((s) => VISIT_NAME.test(s.name));
  return lastVisit >= 0 ? lastVisit : steps.findIndex((s) => s.name === FIRST_MEETING_NAME);
}
