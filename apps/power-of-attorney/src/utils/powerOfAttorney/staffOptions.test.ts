import { describe, expect, it } from 'vitest';
import { buildPickerSections } from '@/shared/staff-directory/assignee';
import type { Operator } from '@/shared/staff-directory/operator';
import { flattenPickerSections } from './staffOptions';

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
