import { describe, expect, it } from 'vitest';
import { buildPickerSections } from '@/shared/staff-directory/assignee';
import type { Operator } from '@/shared/staff-directory/operator';
import { companyOptions, departmentOptions, flattenPickerSections, peopleInCompany, peopleInDepartmentName } from './staffOptions';

const person = (id: number, fullName: string, departmentName: string, departmentOrder: number): Operator => ({
  id,
  fullName,
  kana: '',
  companyName: '本社',
  departmentName,
  departmentOrder,
  retiredOn: null,
});

const people = [person(1, '青木 一郎', '総務部', 1), person(2, '井上 花子', '税務部', 2), person(3, '上田 次郎', '税務部', 2)];

describe('flattenPickerSections', () => {
  it('塊の先頭の行にだけ見出しを付け、部署の順に1本へ並べる', () => {
    const options = flattenPickerSections(buildPickerSections(people, { query: '', directoryIdOf: (p) => p.id }));
    expect(options.map((o) => [o.person.fullName, o.sectionLabel, o.heading])).toEqual([
      ['青木 一郎', '総務部', true],
      ['井上 花子', '税務部', true],
      ['上田 次郎', '税務部', false],
    ]);
  });

  it('自分は先頭の塊と部署の塊の両方に別の行として出る', () => {
    const options = flattenPickerSections(
      buildPickerSections(people, { query: '', directoryIdOf: (p) => p.id, quick: { meId: 2, recentIds: [] } }),
    );
    expect(options.filter((o) => o.person.id === 2)).toHaveLength(2);
    expect(options[0]).toMatchObject({ heading: true, showDepartment: true });
  });

  it('検索で当たらない塊は見出しごと消える', () => {
    const options = flattenPickerSections(buildPickerSections(people, { query: '上田', directoryIdOf: (p) => p.id }));
    expect(options.map((o) => o.person.fullName)).toEqual(['上田 次郎']);
    expect(options[0]!.heading).toBe(true);
  });
});

describe('会社 → 部門 の絞り込み', () => {
  const staff: Operator[] = [
    { ...person(1, '青木 一郎', '総務部', 3), companyName: '税理士法人' },
    { ...person(2, '井上 花子', '税務部', 1), companyName: '税理士法人' },
    { ...person(3, '上田 次郎', '税務部', 5), companyName: 'コンサル' },
    { ...person(4, '江口 三郎', '', 9), companyName: 'コンサル', departmentOrder: null },
  ];

  it('会社は台帳の表示順で、人数を添える', () => {
    expect(companyOptions(staff)).toEqual([
      { value: '税理士法人', count: 2 },
      { value: 'コンサル', count: 2 },
    ]);
  });

  it('会社を選ぶとその会社の部門だけ、部署なしは最後', () => {
    expect(departmentOptions(staff, 'コンサル')).toEqual([
      { value: '税務部', count: 1 },
      { value: '部署なし', count: 1 },
    ]);
  });

  it('会社を選ばないとき、同じ名前の部門は会社をまたいで1つにまとめる', () => {
    expect(departmentOptions(staff, null)).toEqual([
      { value: '税務部', count: 2 },
      { value: '総務部', count: 1 },
      { value: '部署なし', count: 1 },
    ]);
  });

  it('会社と部門の両方で絞る', () => {
    const hits = peopleInDepartmentName(peopleInCompany(staff, '税理士法人'), '税務部');
    expect(hits.map((p) => p.id)).toEqual([2]);
    expect(peopleInDepartmentName(staff, '部署なし').map((p) => p.id)).toEqual([4]);
    expect(peopleInCompany(staff, null)).toHaveLength(4);
  });
});
