import { describe, expect, it } from 'vitest';
import type { ProgressStep } from '@/types/shared';
import {
  DEFAULT_PROGRESS_STEPS,
  addVisitStep,
  getAddVisitIndex,
  removeVisitStep,
} from './progress-utils';

const make = (...list: string[]): ProgressStep[] => list.map((name, i) => ({ id: `s${i}`, name, date: null }));
const names = (list: ProgressStep[]) => list.map((s) => s.name);

const newCase = () => DEFAULT_PROGRESS_STEPS.map((s) => ({ ...s }));
/** 2026-12-26 より前に登録した案件に入っている工程 */
const oldCase = () => make('初回連絡', '初回面談', '2回目訪問', '遺産分割協議完了');

describe('新しい案件の工程メモ', () => {
  it('初回連絡と初回面談だけ', () => {
    expect(names(newCase())).toEqual(['初回連絡', '初回面談']);
  });
});

describe('訪問の追加', () => {
  it('新しい案件では、初回面談の次に2回目から足せる', () => {
    const once = addVisitStep(newCase(), getAddVisitIndex(newCase()));
    expect(names(once)).toEqual(['初回連絡', '初回面談', '2回目訪問']);
    expect(once[2]).toMatchObject({ date: null, isDynamic: true });

    const twice = addVisitStep(once, getAddVisitIndex(once));
    expect(names(twice)).toEqual(['初回連絡', '初回面談', '2回目訪問', '3回目訪問']);
  });

  it('以前の案件では、2回目訪問の次に3回目を足し、後ろの工程は残す', () => {
    const added = addVisitStep(oldCase(), getAddVisitIndex(oldCase()));
    expect(names(added)).toEqual(['初回連絡', '初回面談', '2回目訪問', '3回目訪問', '遺産分割協議完了']);
  });

  it('元の配列は書き換えない', () => {
    const original = oldCase();
    addVisitStep(original, 2);
    expect(original).toEqual(oldCase());
  });
});

describe('訪問の削除', () => {
  it('残りの訪問を2回目から振り直し、日付は残す。元の配列は書き換えない', () => {
    const list = make('初回連絡', '初回面談', '2回目訪問', '3回目訪問', '遺産分割協議完了');
    list[3].date = '2026-05-01';
    const removed = removeVisitStep(list, 2);
    expect(names(removed)).toEqual(['初回連絡', '初回面談', '2回目訪問', '遺産分割協議完了']);
    expect(removed[2].date).toBe('2026-05-01');
    expect(list[3].name).toBe('3回目訪問');
  });
});

describe('「訪問日を追加」ボタンの位置', () => {
  it('最後の訪問の下。訪問が無ければ初回面談の下', () => {
    expect(getAddVisitIndex(newCase())).toBe(1);
    expect(getAddVisitIndex(oldCase())).toBe(2);
    expect(getAddVisitIndex(make('初回連絡', '初回面談', '2回目訪問', '3回目訪問'))).toBe(3);
  });

  it('面談も訪問も無ければ出さない', () => {
    expect(getAddVisitIndex(make('初回連絡'))).toBe(-1);
  });
});
