import { describe, expect, it } from 'vitest';
import { hasPersonInput, pastePeople } from './family-entry';
import { mergeRelatedEntries } from './related-entry';
import { emptyPerson } from './schema';
import { exampleCase } from './sample';

const create = () => emptyPerson('new', 'relative', 'child');
describe('親族のまとめて入力', () => {
  it('氏名、区分、続柄を書き分けて登録し、自由入力の続柄を保持する', () => {
    let index = 0;
    const result = pastePeople([create()], 0, 0, '子\t四男\t甲野 四郎\tコウノ シロウ\t1980/1/2\t架空市\t会社員\t存命\n配偶者\t妻\t甲野 花子\t\t1950-01-01\t架空市\t無職\t', () => emptyPerson(`new${index++}`, 'relative', 'child'), new Set(), true, true, 10);
    expect(result.rows?.map((person) => [person.relation, person.relationLabel, person.name, person.birthDate])).toEqual([['child', '四男', '甲野 四郎', '1980-01-02'], ['spouse', '妻', '甲野 花子', '1950-01-01']]);
  });
  it('登録済みの区分・親子関係・相続人の指定を保持し、IDを変えない', () => {
    const body = exampleCase();
    const persons = body.persons;
    const grandson = persons.find((person) => person.id === 'taro')!;
    const result = pastePeople(persons, persons.indexOf(grandson), 2, '甲野 次郎改\tコウノ ジロウ', create, new Set(persons.map((person) => person.id)), true, false, 100);
    expect(result.rows?.[persons.indexOf(grandson)]).toEqual({ ...grandson, name: '甲野 次郎改', kana: 'コウノ ジロウ' });
    expect(mergeRelatedEntries(persons, result.rows!, hasPersonInput).map((person) => person.id)).toEqual(persons.map((person) => person.id));
    expect(pastePeople(persons, persons.indexOf(grandson), 0, '配偶者\t妻', create, new Set(persons.map((person) => person.id)), true, false, 100).error).toBeTruthy();
  });
  it('同じ表で後から追加した親の氏名を指定できる', () => {
    let index = 0;
    const result = pastePeople([create()], 0, 0, '孫・ひ孫\t孫\t甲野 孫\t\t2010-01-01\t\t存命\t甲野 長男\n子\t長男\t甲野 長男\t\t1970-01-01\t\t死亡\t', () => emptyPerson(`p${index++}`, 'relative', 'child'), new Set(), true, false, 10, true);
    expect(result.rows?.[0].parentPersonId).toBe(result.rows?.[1].id);
    expect(result.rows?.[1].deceased).toBe(true);
  });
});
