import { isRealDate } from './dates';
import { emptyPerson, RELATIONS, type Person, type Relation } from './schema';

export const MAX_PERSONS = 100;
export const PARENT_OF: Partial<Record<Relation, Relation[]>> = { descendant: ['child', 'descendant'], nephew: ['sibling'], parent: ['grandparent'] };

export const familyType = (person: Person): string => person.relation ?? person.kind;
export const familyTypeLabel = (person: Person): string => person.relation ? RELATIONS[person.relation] : person.kind === 'corporation' ? '法人・団体' : '個人';
export const relativeOptions = Object.entries(RELATIONS).map(([value, label]) => ({ value, label }));
export const recipientOptions = [{ value: 'other', label: '個人' }, { value: 'corporation', label: '法人・団体' }];

export const hasPersonInput = (person: Person) =>
  Boolean(person.relationLabel.trim() || person.name.trim() || person.kana.trim() || person.address.trim() || person.birthDate || person.occupation.trim() || person.deceased || person.parentPersonId);

export function setNewPersonType(person: Person, value: string): Partial<Person> {
  const relation = value in RELATIONS ? value as Relation : null;
  const kind = relation ? 'relative' : value === 'corporation' ? 'corporation' : 'other';
  const defaults = emptyPerson(person.id, kind, relation);
  return { kind, relation, relationLabel: defaults.relationLabel, parentPersonId: null, adopted: false, adoptedOn: '', halfBlood: false, excluded: false, renounced: false, otherParent: false, fetus: false, simultaneousDeath: false, dualQualification: false, manualRepresenting: null, ...(kind === 'corporation' ? { birthDate: '', deceased: false, deathDate: '', occupation: '' } : {}) };
}

type Result = { rows: Person[]; error?: never } | { rows?: never; error: string };
const text = (value: string, max: number) => { if (value.length > max) throw new Error('文字数が多すぎます'); return value; };
const dateValue = (raw: string) => {
  const value = raw.normalize('NFKC').replace(/\//g, '-').replace(/^(\d{4})-(\d{1,2})-(\d{1,2})$/, (_, y, m, d) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
  if (value !== '' && !isRealDate(value)) throw new Error('年月日を確認してください');
  return value;
};

/** 列順は画面に合わせる。既存の親族区分、ID、親子関係や詳細設定は保持する。 */
export function pastePeople(rows: Person[], startRow: number, startColumn: number, clipboard: string, create: () => Person, registered: ReadonlySet<string>, relatives: boolean, notarial: boolean, maxRows: number, showParents = false): Result {
  const options = relatives ? relativeOptions : recipientOptions;
  const columns = ['区分', '続柄', '氏名', 'フリガナ', '生年月日', '住所', ...(notarial ? ['職業'] : []), '亡くなっている', ...(showParents ? ['親にあたる人'] : [])];
  const lines = clipboard.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((line) => line.split('\t'));
  if (lines.some((line) => startColumn + line.length > columns.length)) return { error: '貼り付ける列数を表の項目に合わせてください。' };
  if (startRow + lines.length > maxRows) return { error: '登録できる人数の上限を超えています。' };
  const next = [...rows];
  const parentRequests = new Map<string, string>();
  for (let offset = 0; offset < lines.length; offset++) {
    const index = startRow + offset;
    let person = next[index] ?? create();
    for (let i = 0; i < lines[offset].length; i++) {
      const label = columns[startColumn + i], raw = lines[offset][i].trim();
      try {
        if (label === '区分') {
          const option = options.find((value) => value.value === raw || value.label === raw);
          if (!option) throw new Error('表の区分から選んでください');
          if (familyType(person) !== option.value) {
            if (registered.has(person.id)) throw new Error('登録済みの区分は変更できません');
            person = { ...person, ...setNewPersonType(person, option.value) };
          }
        } else if (label === '続柄') person = { ...person, relationLabel: text(raw, 40) };
        else if (label === '氏名') person = { ...person, name: text(raw, 100) };
        else if (label === 'フリガナ') person = { ...person, kana: text(raw, 100) };
        else if (label === '住所') person = { ...person, address: text(raw, 200) };
        else if (label === '生年月日' || label === '職業') {
          if (person.kind === 'corporation' && raw !== '') throw new Error('法人・団体には入力できません');
          person = label === '生年月日' ? { ...person, birthDate: dateValue(raw) } : { ...person, occupation: text(raw, 60) };
        } else if (label === '親にあたる人') parentRequests.set(person.id, raw);
        else if (label === '亡くなっている') {
          if (person.kind === 'corporation' && raw !== '') throw new Error('法人・団体には入力できません');
          const value = raw.normalize('NFKC').toLowerCase();
          if (!['', '0', '1', 'true', 'false', 'はい', 'いいえ', '○', '×', '死亡', '存命'].includes(value)) throw new Error('死亡・存命を確認してください');
          const deceased = ['1', 'true', 'はい', '○', '死亡'].includes(value);
          person = { ...person, deceased, deathDate: deceased ? person.deathDate : '' };
        }
      } catch (error) { return { error: `${index + 1}行目の「${label}」: ${error instanceof Error ? error.message : '入力を確認してください'}。` }; }
    }
    next[index] = person;
  }
  for (const [id, name] of parentRequests) {
    const index = next.findIndex((person) => person.id === id);
    const person = next[index];
    const allowed = person.relation ? PARENT_OF[person.relation] : undefined;
    const normalized = (value: string) => value.normalize('NFKC').replace(/\s/g, '');
    const matches = next.filter((parent) => parent.id !== id && parent.relation && allowed?.includes(parent.relation) && normalized(parent.name) === normalized(name));
    if (name && matches.length !== 1) return { error: `${index + 1}行目の親にあたる人を、登録済みの氏名か選択欄から指定してください。` };
    next[index] = { ...person, parentPersonId: name ? matches[0].id : null };
  }
  return { rows: next };
}
