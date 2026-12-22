import { describe, expect, it } from 'vitest';
import { NO_DEPARTMENT, countByDepartment, countMissing, filledColumns, groupByDepartment, isMissing, matchesAffiliation, nextStaffId, pageNumbers, paginate, parseMissing, parsePage } from './staffList';
import type { Staff } from './types';

// 未入力の判定と区切りに関わる項目だけ持たせた架空の社員
function staff(
  id: number,
  p: { givenName?: string; familyKana?: string; givenKana?: string; no?: string; mobile?: string; company?: number; dept?: number } = {},
): Staff {
  return {
    id,
    givenName: p.givenName ?? '太郎',
    familyKana: p.familyKana ?? 'ヤマダ',
    givenKana: p.givenKana ?? 'タロウ',
    employeeNo: p.no ?? null,
    mobilePhone: p.mobile ?? '',
    companyId: p.company ?? null,
    companyName: p.company ? `会社${p.company}` : null,
    departmentId: p.dept ?? null,
    departmentName: p.dept ? `部署${p.dept}` : null,
  } as Staff;
}

describe('parseMissing', () => {
  it('知らない値は絞り込みなし', () => {
    expect(parseMissing('kana')).toBe('kana');
    expect(parseMissing('mobile')).toBe('mobile');
    expect(parseMissing('name')).toBeNull();
    expect(parseMissing(null)).toBeNull();
  });
});

describe('isMissing / countMissing', () => {
  it('フリガナは姓の読みが空か、名があるのに名の読みが空なら未入力', () => {
    expect(isMissing(staff(1, { givenKana: '' }), 'kana')).toBe(true);
    expect(isMissing(staff(1, { givenName: '', givenKana: '' }), 'kana')).toBe(false);
    expect(isMissing(staff(1, { familyKana: '' }), 'kana')).toBe(true);
    expect(isMissing(staff(1), 'kana')).toBe(false);
  });

  it('項目ごとに数える', () => {
    const rows = [staff(1, { no: '1', mobile: '090-0000-0001' }), staff(2, { familyKana: '' }), staff(3, { mobile: '090-0000-0003' })];
    expect(countMissing(rows)).toEqual({ kana: 1, employeeNo: 2, mobile: 1 });
  });
});

describe('groupByDepartment', () => {
  it('主所属の会社・部署が変わったところで区切る（離れて同じ部署が出たら別の塊）', () => {
    const rows = [
      staff(1, { company: 1, dept: 1 }),
      staff(2, { company: 1, dept: 1 }),
      staff(3, { company: 1 }),
      staff(4, {}),
      staff(5, { company: 1, dept: 1 }),
    ];
    expect(groupByDepartment(rows).map((g) => [g.departmentName, g.staff.map((s) => s.id)])).toEqual([
      ['部署1', [1, 2]],
      [null, [3]],
      [null, [4]],
      ['部署1', [5]],
    ]);
  });
});

describe('nextStaffId', () => {
  it('並びのとおり次の人。最後の人と一覧に無い人は null', () => {
    const rows = [staff(5), staff(2), staff(9)];
    expect(nextStaffId(rows, 5)).toBe(2);
    expect(nextStaffId(rows, 2)).toBe(9);
    expect(nextStaffId(rows, 9)).toBeNull();
    expect(nextStaffId(rows, 7)).toBeNull();
  });
});

describe('部署の絞り込みと人数', () => {
  // 所属だけ持たせた架空の社員。[会社 id, 部署 id] の並び（先頭が主所属）
  const member = (id: number, affs: [number, number | null][]) =>
    ({
      id,
      affiliations: affs.map(([companyId, departmentId], i) => ({
        companyId,
        companyName: `会社${companyId}`,
        departmentId,
        departmentName: departmentId === null ? null : `部署${departmentId}`,
        employeeNo: null,
        isPrimary: i === 0,
      })),
    }) as unknown as Staff;
  const rows = [member(1, [[1, 10]]), member(2, [[1, 10], [2, 20]]), member(3, [[1, null]]), member(4, [[2, null]]), member(5, [])];

  it('兼務先の部署でも当たる', () => {
    expect(rows.filter((s) => matchesAffiliation(s, '', '20')).map((s) => s.id)).toEqual([2]);
  });

  it('未所属は会社を選ぶとその会社の中で、選ばなければ部署が1つも無い人', () => {
    expect(rows.filter((s) => matchesAffiliation(s, '', NO_DEPARTMENT)).map((s) => s.id)).toEqual([3, 4, 5]);
    expect(rows.filter((s) => matchesAffiliation(s, '2', NO_DEPARTMENT)).map((s) => s.id)).toEqual([4]);
  });

  it('選択肢の人数は選んだときに出る人数と同じ', () => {
    for (const company of ['', '1', '2']) {
      const counts = countByDepartment(rows, company);
      for (const dept of ['10', '20', NO_DEPARTMENT]) {
        expect(counts.get(dept) ?? 0).toBe(rows.filter((s) => matchesAffiliation(s, company, dept)).length);
      }
    }
  });
});

describe('ページ送り', () => {
  const list = Array.from({ length: 120 }, (_, i) => i + 1);

  it('50人ずつ切り、最後のページは残りだけ', () => {
    expect(paginate(list, 1)).toMatchObject({ page: 1, pageCount: 3, start: 0 });
    expect(paginate(list, 1).items).toHaveLength(50);
    expect(paginate(list, 3).items).toEqual(list.slice(100));
  });

  it('範囲外のページは端へ寄せる（絞り込みで人数が減ったとき）', () => {
    expect(paginate(list, 9).page).toBe(3);
    expect(paginate(list, 0).page).toBe(1);
    expect(paginate([], 2)).toMatchObject({ page: 1, pageCount: 1, items: [] });
  });

  it('?page= は1以上の整数だけ読む', () => {
    expect(parsePage('2')).toBe(2);
    for (const v of [null, '', '0', '-1', '1.5', 'abc']) expect(parsePage(v)).toBe(1);
  });

  it('ページ番号は最初・最後・前後2つ。1つだけ飛ぶところは番号で埋める', () => {
    expect(pageNumbers(1, 2)).toEqual([1, 2]);
    expect(pageNumbers(1, 10)).toEqual([1, 2, 3, '…', 10]);
    expect(pageNumbers(5, 10)).toEqual([1, 2, 3, 4, 5, 6, 7, '…', 10]);
    expect(pageNumbers(6, 20)).toEqual([1, '…', 4, 5, 6, 7, 8, '…', 20]);
  });
});

describe('filledColumns', () => {
  it('全員が空の列は外し、1人でも入っていれば残す', () => {
    const blank = { ...staff(1, { no: '' }), nameKana: '', mobilePhone: '' };
    expect([...filledColumns([blank])]).toEqual([]);
    expect([...filledColumns([])]).toEqual([]);
    expect([...filledColumns([blank, { ...blank, id: 2, employeeNo: '12', nameKana: 'ヤマダ' }])]).toEqual(['employeeNo', 'kana']);
  });
});
