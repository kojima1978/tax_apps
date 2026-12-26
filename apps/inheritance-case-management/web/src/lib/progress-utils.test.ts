import { describe, expect, it } from 'vitest';
import type { ProgressStep } from '@/types/shared';
import {
  DEFAULT_PROGRESS_STEPS,
  addVisitStep,
  copyScheduleToProgress,
  getAddVisitIndex,
  removeProgressStep,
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
    const removed = removeProgressStep(list, 2);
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

describe('工程の削除', () => {
  it('訪問でない工程を消しても、訪問の番号は変えない', () => {
    const list = make('初回連絡', '3回目訪問', '遺産分割協議完了');
    expect(names(removeProgressStep(list, 2))).toEqual(['初回連絡', '3回目訪問']);
  });
});

describe('工程表から工程メモへ写す', () => {
  const schedule = (...ids: string[]) => ids.map((id) => ({ id, title: `${id}の打合せ` }));

  it('初めては初回面談の下に、完了日が空の行として入る', () => {
    const copied = copyScheduleToProgress(newCase(), schedule('a', 'b'));
    expect(names(copied)).toEqual(['初回連絡', '初回面談', '第1回 aの打合せ', '第2回 bの打合せ']);
    expect(copied[2]).toEqual({ id: 'plan-a', name: '第1回 aの打合せ', date: null, memo: '', isDynamic: true });
  });

  it('以前の案件の工程も残す。初回面談が無ければ最後に足す', () => {
    expect(names(copyScheduleToProgress(oldCase(), schedule('a')))).toEqual(['初回連絡', '初回面談', '第1回 aの打合せ', '2回目訪問', '遺産分割協議完了']);
    expect(names(copyScheduleToProgress(make('相談'), schedule('a')))).toEqual(['相談', '第1回 aの打合せ']);
    expect(names(copyScheduleToProgress([], schedule('a')))).toEqual(['第1回 aの打合せ']);
  });

  it('写し直しても完了日と備考は残り、行は増えない。同じ内容なら何も変わらない', () => {
    const copied = copyScheduleToProgress(newCase(), schedule('a', 'b'));
    copied[2] = { ...copied[2], date: '2027-01-10', memo: '来所' };
    expect(copyScheduleToProgress(copied, schedule('a', 'b'))).toEqual(copied);
    const renamed = copyScheduleToProgress(copied, [{ id: 'a', title: '資料の確認' }, { id: 'b', title: '' }]);
    expect(renamed[2]).toMatchObject({ name: '第1回 資料の確認', date: '2027-01-10', memo: '来所' });
    expect(renamed[3].name).toBe('第2回');
    expect(renamed).toHaveLength(4);
  });

  it('途中に増えた回と並べ替えは工程表の順。手で足した工程は動かさない', () => {
    const copied = copyScheduleToProgress(newCase(), schedule('a', 'b'));
    copied.splice(3, 0, { id: 'own', name: '2回目訪問', date: null, isDynamic: true });
    expect(names(copyScheduleToProgress(copied, schedule('b', 'x', 'a')))).toEqual([
      '初回連絡', '初回面談', '第1回 bの打合せ', '2回目訪問', '第2回 xの打合せ', '第3回 aの打合せ',
    ]);
  });

  it('工程表から消えた回は、空なら外し、記録があれば残す', () => {
    const copied = copyScheduleToProgress(newCase(), schedule('a', 'b', 'c'));
    copied[3] = { ...copied[3], memo: '電話で確認' };
    expect(names(copyScheduleToProgress(copied, schedule('c')))).toEqual(['初回連絡', '初回面談', 'bの打合せ', '第1回 cの打合せ']);
  });

  it('写した回の名前が「N回目訪問」でも、訪問の番号付けには数えない', () => {
    const copied = copyScheduleToProgress(newCase(), [{ id: 'a', title: '5回目訪問' }]);
    expect(getAddVisitIndex(copied)).toBe(1);
    expect(names(addVisitStep(copied, 1))[2]).toBe('2回目訪問');
  });
});
