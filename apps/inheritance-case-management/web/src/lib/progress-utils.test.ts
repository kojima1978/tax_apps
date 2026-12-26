import { describe, expect, it } from 'vitest';
import type { ProgressStep } from '@/types/shared';
import {
  DEFAULT_PROGRESS_STEPS,
  addVisitStep,
  copyScheduleToProgress,
  getLastRoundIndex,
  progressStepLabel,
  removeProgressStep,
  splitRound,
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
    const once = addVisitStep(newCase());
    expect(names(once)).toEqual(['初回連絡', '初回面談', '2回目訪問']);
    expect(once[2]).toMatchObject({ date: null, isDynamic: true });

    const twice = addVisitStep(once);
    expect(names(twice)).toEqual(['初回連絡', '初回面談', '2回目訪問', '3回目訪問']);
  });

  it('以前の案件では、2回目訪問の次に3回目を足し、後ろの工程は残す', () => {
    const added = addVisitStep(oldCase());
    expect(names(added)).toEqual(['初回連絡', '初回面談', '2回目訪問', '3回目訪問', '遺産分割協議完了']);
  });

  it('元の配列は書き換えない', () => {
    const original = oldCase();
    addVisitStep(original);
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

describe('画面に出す名前', () => {
  it('初回連絡を第0回、初回面談を第1回と数え、ほかの工程はそのまま', () => {
    expect(oldCase().map(progressStepLabel)).toEqual(['第0回 初回連絡', '第1回 初回面談', '第2回 訪問', '遺産分割協議完了']);
    expect(copyScheduleToProgress(newCase(), [{ id: 'a', title: '資料集め' }]).map(progressStepLabel)).toEqual(['第0回 初回連絡', '第1回 初回面談（資料集め）']);
  });
});

describe('「1回増やす」の位置', () => {
  it('最後の回の下。訪問が無ければ初回面談の下、工程表を写していればその最後の回の下', () => {
    expect(getLastRoundIndex(newCase())).toBe(1);
    expect(getLastRoundIndex(oldCase())).toBe(2);
    expect(getLastRoundIndex(copyScheduleToProgress(oldCase(), [{ id: 'a', title: '' }, { id: 'b', title: '' }, { id: 'c', title: '' }]))).toBe(3);
  });

  it('どの回も無ければ出さない', () => {
    expect(getLastRoundIndex(make('初回連絡'))).toBe(-1);
  });
});

describe('工程の削除', () => {
  it('訪問でない工程を消しても、訪問の番号は変えない', () => {
    const list = make('初回連絡', '3回目訪問', '遺産分割協議完了');
    expect(names(removeProgressStep(list, 2))).toEqual(['初回連絡', '3回目訪問']);
  });

  it('消した訪問より前の番号は変えない', () => {
    expect(names(removeProgressStep(make('6回目訪問', '7回目訪問', '8回目訪問'), 1))).toEqual(['6回目訪問', '7回目訪問']);
  });
});

describe('工程表から工程メモへ写す', () => {
  const schedule = (...ids: string[]) => ids.map((id) => ({ id, title: `${id}の打合せ` }));

  it('第1回は初回面談の行に重ね、第2回からを下に足す', () => {
    const copied = copyScheduleToProgress(newCase(), schedule('a', 'b'));
    expect(names(copied)).toEqual(['初回連絡', '第1回 初回面談（aの打合せ）', '第2回 bの打合せ']);
    expect(copied[2]).toEqual({ id: 'plan-b', name: '第2回 bの打合せ', date: null, memo: '', isDynamic: true });
  });

  it('初回面談と訪問の完了日・備考は、同じ回に引き継ぐ。ほかの工程は残す', () => {
    const list = oldCase();
    list[1] = { ...list[1], date: '2026-12-01', memo: 'ご自宅' };
    list[2] = { ...list[2], date: '2027-01-08' };
    const copied = copyScheduleToProgress(list, schedule('a', 'b', 'c'));
    expect(names(copied)).toEqual(['初回連絡', '第1回 初回面談（aの打合せ）', '第2回 bの打合せ', '第3回 cの打合せ', '遺産分割協議完了']);
    expect(copied[1]).toMatchObject({ date: '2026-12-01', memo: 'ご自宅' });
    expect(copied[2].date).toBe('2027-01-08');
  });

  it('工程表より後の回の訪問は残す。当たる工程が無ければ最後に足す', () => {
    expect(names(copyScheduleToProgress(oldCase(), schedule('a')))).toEqual(['初回連絡', '第1回 初回面談（aの打合せ）', '2回目訪問', '遺産分割協議完了']);
    expect(names(copyScheduleToProgress(make('相談'), schedule('a')))).toEqual(['相談', '第1回 初回面談（aの打合せ）']);
    expect(names(copyScheduleToProgress([], schedule('a')))).toEqual(['第1回 初回面談（aの打合せ）']);
  });

  it('数え方をそろえる前に写した案件は、保存し直すと初回面談と第1回が1行になる', () => {
    const before: ProgressStep[] = [
      { id: 'step-1', name: '初回連絡', date: null }, { id: 'step-2', name: '初回面談', date: '2026-12-01' },
      { id: 'plan-a', name: '第1回 aの打合せ', date: null, memo: '持ち物を連絡' }, { id: 'plan-b', name: '第2回 bの打合せ', date: null, memo: '' },
      { id: 'step-3', name: '2回目訪問', date: null }, { id: 'step-4', name: '遺産分割協議完了', date: null },
    ];
    const copied = copyScheduleToProgress(before, schedule('a', 'b'));
    expect(names(copied)).toEqual(['初回連絡', '第1回 初回面談（aの打合せ）', '第2回 bの打合せ', '遺産分割協議完了']);
    expect(copied[1]).toMatchObject({ id: 'plan-a', date: '2026-12-01', memo: '持ち物を連絡' });
    expect(copyScheduleToProgress(copied, schedule('a', 'b'))).toEqual(copied);
  });

  it('完了日が食い違うときは、まとめずに両方残す', () => {
    const list: ProgressStep[] = [
      { id: 'step-2', name: '初回面談', date: '2026-12-01' }, { id: 'plan-a', name: '第1回 aの打合せ', date: '2026-12-08' },
    ];
    expect(copyScheduleToProgress(list, schedule('a')).map((s) => s.date)).toEqual(['2026-12-01', '2026-12-08']);
  });

  it('写し直しても完了日と備考は残り、行は増えない。同じ内容なら何も変わらない', () => {
    const copied = copyScheduleToProgress(newCase(), schedule('a', 'b'));
    copied[1] = { ...copied[1], date: '2027-01-10', memo: '来所' };
    expect(copyScheduleToProgress(copied, schedule('a', 'b'))).toEqual(copied);
    const renamed = copyScheduleToProgress(copied, [{ id: 'a', title: '資料の確認' }, { id: 'b', title: '' }]);
    expect(renamed[1]).toMatchObject({ name: '第1回 初回面談（資料の確認）', date: '2027-01-10', memo: '来所' });
    expect(renamed[2].name).toBe('第2回');
    expect(renamed).toHaveLength(3);
  });

  it('途中に増えた回は工程表の順。手で足した工程は動かさない', () => {
    const copied = copyScheduleToProgress(newCase(), schedule('a', 'b'));
    copied.splice(2, 0, { id: 'own', name: '現地確認', date: null, isDynamic: true });
    expect(names(copyScheduleToProgress(copied, schedule('a', 'x', 'b')))).toEqual([
      '初回連絡', '第1回 初回面談（aの打合せ）', '現地確認', '第2回 xの打合せ', '第3回 bの打合せ',
    ]);
  });

  it('工程表から消えた回は、空なら外し、記録があれば残す', () => {
    const copied = copyScheduleToProgress(newCase(), schedule('a', 'b', 'c', 'd'));
    copied[2] = { ...copied[2], memo: '電話で確認' };
    expect(names(copyScheduleToProgress(copied, schedule('a', 'd')))).toEqual(['初回連絡', '第1回 初回面談（aの打合せ）', 'bの打合せ', '第2回 dの打合せ']);
  });

  it('第1回を減らしても、初回面談の完了日は新しい第1回に残る', () => {
    const copied = copyScheduleToProgress(newCase(), schedule('a', 'b'));
    copied[1] = { ...copied[1], date: '2026-12-01' };
    const next = copyScheduleToProgress(copied, schedule('b'));
    expect(names(next)).toEqual(['初回連絡', '第1回 初回面談（bの打合せ）']);
    expect(next[1].date).toBe('2026-12-01');
  });
});

describe('splitRound', () => {
  it('「第N回」と内容に分ける', () => {
    expect(splitRound('第0回 初回連絡')).toEqual({ round: '第0回', title: '初回連絡' });
    expect(splitRound('第12回 訪問')).toEqual({ round: '第12回', title: '訪問' });
  });
  it('どの回でもない工程は内容だけ', () => {
    expect(splitRound('遺産分割協議完了')).toEqual({ round: '', title: '遺産分割協議完了' });
    expect(splitRound('第3回訪問')).toEqual({ round: '', title: '第3回訪問' });
  });
});
