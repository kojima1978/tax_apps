// 原本は tax_apps/shared/staff-directory/。写しを直さず原本を直して `bash shared/sync.sh` で配る
//
// 案件の担当者（社員台帳の ID と、選んだ時点の氏名の写し）を選ぶ・絞り込むための決まりごと。
// 画面（AssigneePicker.tsx）とは分けて置き、ここだけをテストする。
import type { Operator } from './operator';

export type Assignee = { staffId: number; name: string };

// ---- 探す・並べる ----

/** 探すときの表記ゆれを寄せる（全角半角・大小・空白・カタカナ/ひらがな） */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/**
 * 選ぶ部品が探す・並べる相手。台帳の Operator のほか、写しを持つアプリ（PB・案件管理）の行も
 * この形に寄せれば同じ決まりで探して並べられる。
 */
export type PersonLike = {
  fullName: string;
  kana: string;
  companyName: string;
  departmentName: string;
  /** 探すときだけ見る追加の手がかり（同姓同名を見分ける社員コードなど） */
  searchExtra?: string;
  /**
   * 部署の並び順。台帳の部署の画面で決めた表示順（会社の表示順 → 部署の表示順）の何番目か。
   * 台帳に届かない・写しが持たないときは null（その部署は名前順で、順のある部署の後ろへ）
   */
  departmentOrder?: number | null;
};

/**
 * 空白で区切った語が全部、名前・読み・部署・会社・追加の手がかりのどれかに含まれていれば当たり。
 * 「さとう 大阪」のように名前と部署を並べて探せる。空の検索語は全員
 */
export function personMatches(person: PersonLike, query: string): boolean {
  const terms = query.split(/\s+/).map(normalizeForSearch).filter((t) => t !== '');
  if (terms.length === 0) return true;
  const fields = [person.fullName, person.kana, person.departmentName, person.companyName, person.searchExtra ?? ''].map(normalizeForSearch);
  return terms.every((term) => fields.some((field) => field.includes(term)));
}

/**
 * 読みのある人を読み順に先へ、読みの無い人は渡された並びのまま後ろへ。
 * 漢字の氏名どうしを localeCompare しても音の順にはならないので、読みの無い人は並べ替えない。
 */
export function sortPeople<T extends PersonLike>(people: readonly T[]): T[] {
  const withKana = people.filter((p) => p.kana !== '');
  const withoutKana = people.filter((p) => p.kana === '');
  withKana.sort((a, b) => normalizeForSearch(a.kana).localeCompare(normalizeForSearch(b.kana), 'ja'));
  return [...withKana, ...withoutKana];
}

export const NO_DEPARTMENT = '部署なし';

export type PersonSection<T extends PersonLike = Operator> = { label: string; people: T[] };

/**
 * 部署ごとの塊。会社が2つ以上あるときだけ見出しに会社名も付ける。
 * 並びは台帳の表示順（departmentOrder）、順の分からない部署は名前順でその後ろ、部署なしは最後。
 * 台帳が止まって順が1つも無ければ全部が名前順になる（選べなくはならない）
 */
export function sectionsByDepartment<T extends PersonLike>(people: readonly T[]): PersonSection<T>[] {
  const multiCompany = new Set(people.map((p) => p.companyName)).size > 1;
  const groups = new Map<string, { members: T[]; order: number | null }>();
  for (const person of people) {
    const department = person.departmentName || NO_DEPARTMENT;
    const label = multiCompany && person.companyName ? `${person.companyName} ${department}` : department;
    const group = groups.get(label) ?? { members: [], order: null };
    group.members.push(person);
    const order = person.departmentOrder ?? null;
    if (order !== null && (group.order === null || order < group.order)) group.order = order;
    groups.set(label, group);
  }
  return [...groups.entries()]
    .sort(([a, ga], [b, gb]) => {
      const aNone = a.endsWith(NO_DEPARTMENT);
      const bNone = b.endsWith(NO_DEPARTMENT);
      if (aNone !== bNone) return aNone ? 1 : -1;
      if (ga.order !== null && gb.order !== null && ga.order !== gb.order) return ga.order - gb.order;
      if ((ga.order === null) !== (gb.order === null)) return ga.order === null ? 1 : -1;
      return a.localeCompare(b, 'ja');
    })
    .map(([label, { members }]) => ({ label, people: sortPeople(members) }));
}

export type DepartmentChoice = { label: string; count: number };

/**
 * 部署で絞り込むプルダウンの選択肢（「部署で絞ってから氏名」を1回で選べるようにするもの）。
 * 見出しと同じ label・同じ並びで、人数を添える。部署が1つしか無ければ空（絞る意味が無い）
 */
export function departmentChoices<T extends PersonLike>(people: readonly T[]): DepartmentChoice[] {
  const sections = sectionsByDepartment(people);
  return sections.length < 2 ? [] : sections.map((s) => ({ label: s.label, count: s.people.length }));
}

/**
 * 部署の絞り込みで選んだ部署の人だけ（label は departmentChoices の label）。
 * 絞っていない（null）・台帳が入れ替わって知らない label になったときは全員 ── 絞り込みで誰も選べなくならないように。
 */
export function peopleInDepartment<T extends PersonLike>(people: readonly T[], label: string | null | undefined): readonly T[] {
  if (!label) return people;
  return sectionsByDepartment(people).find((s) => s.label === label)?.people ?? people;
}

// ---- 会社 → 部門の2段の絞り込み（選ぶダイアログ） ----

export type FilterOption = { value: string; count: number };

/**
 * 会社の絞り込みの選択肢。台帳の表示順（その会社の部署の順の一番小さいもの）→ 名前順。
 * 会社名の無い人は選択肢にしない。会社が1つしか無ければ空（絞る意味が無い）
 */
export function companyOptions<T extends PersonLike>(people: readonly T[]): FilterOption[] {
  const groups = new Map<string, { count: number; order: number | null }>();
  for (const p of people) {
    if (!p.companyName) continue;
    const g = groups.get(p.companyName) ?? { count: 0, order: null };
    g.count += 1;
    const order = p.departmentOrder ?? null;
    if (order !== null && (g.order === null || order < g.order)) g.order = order;
    groups.set(p.companyName, g);
  }
  if (groups.size < 2) return [];
  return [...groups.entries()]
    .sort(([a, ga], [b, gb]) => {
      if (ga.order !== null && gb.order !== null && ga.order !== gb.order) return ga.order - gb.order;
      if ((ga.order === null) !== (gb.order === null)) return ga.order === null ? 1 : -1;
      return a.localeCompare(b, 'ja');
    })
    .map(([value, { count }]) => ({ value, count }));
}

/** 会社で絞った人（null は全員） */
export function peopleInCompany<T extends PersonLike>(people: readonly T[], company: string | null): readonly T[] {
  return company === null ? people : people.filter((p) => p.companyName === company);
}

/**
 * 部門の絞り込みの選択肢（値は部署名、無い人は「部署なし」）。並びは一覧の見出しと同じ台帳の表示順。
 * 渡す people は会社で絞った後のもの。会社を選んでいないとき、別の会社に同じ名前の部門があれば1つにまとめる。
 * 部門が1つしか無ければ空
 */
export function departmentOptions<T extends PersonLike>(people: readonly T[]): FilterOption[] {
  const sections = sectionsByDepartment(people.map((p) => ({ ...p, companyName: '' })));
  return sections.length < 2 ? [] : sections.map((s) => ({ value: s.label, count: s.people.length }));
}

/** 部門で絞った人（null は全員） */
export function peopleInDepartmentName<T extends PersonLike>(people: readonly T[], department: string | null): readonly T[] {
  if (department === null) return people;
  return people.filter((p) => (p.departmentName || NO_DEPARTMENT) === department);
}

/**
 * 部署名 → 台帳の表示順。部署名しか持たない写し（PB）が、台帳から読めた操作者の一覧で順を引くためのもの。
 * 別の会社に同じ名前の部署があれば前のほう（小さい番号）を採る。台帳に届かなければ空を渡す（名前順に戻る）
 */
export function departmentOrderByName(people: readonly Pick<Operator, 'departmentName' | 'departmentOrder'>[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const p of people) {
    if (!p.departmentName || p.departmentOrder === null) continue;
    const current = map.get(p.departmentName);
    if (current === undefined || p.departmentOrder < current) map.set(p.departmentName, p.departmentOrder);
  }
  return map;
}

/** 選ぶ一覧の1つの塊。showDepartment は行に部署名を添えるか（部署の塊では見出しが言うので添えない） */
export type PickerSection<T extends PersonLike> = PersonSection<T> & { kind: 'search' | 'me' | 'recent' | 'department'; showDepartment: boolean };

export const ME_SECTION_LABEL = '自分（操作者）';
export const RECENT_SECTION_LABEL = '最近選んだ人';

/**
 * 担当者を選ぶ一覧の組み立て（台帳のダイアログ・PB の選択欄で同じ決まり）。
 * - 検索語があれば当たった人だけを1つの塊に
 * - 無ければ先頭に「自分（操作者）」「最近選んだ人」（quick のとき）、そのあと部署ごと
 * - 部署で絞っているときはその部署だけ（検索語はその部署の中で当てる）
 * 自分と最近は台帳ID で持つので、写しの行は directoryIdOf で台帳ID を引く。
 */
export function buildPickerSections<T extends PersonLike>(
  people: readonly T[],
  options: {
    query: string;
    directoryIdOf: (person: T) => number | null;
    quick?: { meId: number | null; recentIds: readonly number[]; meLabel?: string };
    /** 部署の絞り込みで選んでいるときはその label（departmentChoices）。絞っていなければ null */
    department?: string | null;
  },
): PickerSection<T>[] {
  const { query, directoryIdOf, quick, department } = options;
  const scoped = peopleInDepartment(people, department);
  if (query.trim() !== '') {
    const hits = sortPeople(scoped.filter((p) => personMatches(p, query)));
    return [{ kind: 'search', label: `検索結果（${hits.length}人）`, people: hits, showDepartment: true }];
  }
  // 部署で絞っているときは自分・最近を挟まず、その部署だけを出す（絞ったものがそのまま出る）
  if (department) return [{ kind: 'department', label: department, people: sortPeople(scoped), showDepartment: false }];
  const byDepartment = sectionsByDepartment(people).map((s): PickerSection<T> => ({ ...s, kind: 'department', showDepartment: false }));
  if (!quick) return byDepartment;
  const findByDirectoryId = (id: number | null) => (id === null ? undefined : people.find((p) => directoryIdOf(p) === id));
  const me = findByDirectoryId(quick.meId);
  const recent = quick.recentIds
    .filter((id) => id !== quick.meId)
    .map(findByDirectoryId)
    .filter((p): p is T => p !== undefined);
  return [
    ...(me ? [{ kind: 'me' as const, label: quick.meLabel ?? ME_SECTION_LABEL, people: [me], showDepartment: true }] : []),
    ...(recent.length > 0 ? [{ kind: 'recent' as const, label: RECENT_SECTION_LABEL, people: recent, showDepartment: true }] : []),
    ...byDepartment,
  ];
}

/**
 * 数列に並んだ一覧で、矢印キーの行き先の番号。↑↓は見た目の上下の段で横位置が一番近い人、←→は並び順の前後。
 * 一番上の段の↑は -1（検索欄へ戻る）。それ以外の端では動かない
 */
export function nextInGrid(cells: readonly { left: number; top: number }[], at: number, key: string): number {
  const from = cells[at];
  if (!from) return at;
  if (key === 'ArrowLeft') return Math.max(at - 1, 0);
  if (key === 'ArrowRight') return Math.min(at + 1, cells.length - 1);
  const down = key === 'ArrowDown';
  // 同じ段でも退職予定の印などで上端が僅かにずれることがあるので、半端な差は同じ段とみなす
  const beyond = cells.map((c, index) => ({ index, dy: down ? c.top - from.top : from.top - c.top, dx: Math.abs(c.left - from.left) })).filter((c) => c.dy > 4);
  if (beyond.length === 0) return down ? at : -1;
  const nearest = Math.min(...beyond.map((c) => c.dy));
  return beyond.filter((c) => c.dy <= nearest + 4).reduce((best, c) => (c.dx < best.dx ? c : best)).index;
}

// ---- 最近選んだ人（全アプリ共通。操作者と同じくゲートウェイのオリジンに1つ） ----

const RECENT_KEY = 'tax-apps:assignee-recent';
export const RECENT_MAX = 5;

/** 先頭へ寄せて重複を消し、上限で切る */
export function pushRecent(ids: readonly number[], id: number, max = RECENT_MAX): number[] {
  return [id, ...ids.filter((x) => x !== id)].slice(0, max);
}

export function readRecentIds(): number[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((x): x is number => Number.isInteger(x) && x > 0).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

export function rememberRecent(id: number) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(pushRecent(readRecentIds(), id)));
  } catch {
    // 控えられなくても選んだこと自体は保存されている
  }
}

// ---- 一覧の絞り込み ----

/** 'all' = 絞らない / 'mine' = 操作者の担当 / 'none' = 担当者なし / 'staff:<台帳ID>' = その人の担当 */
export type AssigneeFilter = 'all' | 'mine' | 'none' | `staff:${number}`;

export function parseAssigneeFilter(value: unknown): AssigneeFilter {
  if (value === 'all' || value === 'mine' || value === 'none') return value;
  if (typeof value === 'string' && /^staff:[1-9]\d*$/.test(value)) return value as AssigneeFilter;
  return 'all';
}

export function staffFilter(staffId: number): AssigneeFilter {
  return `staff:${staffId}`;
}

/** 1件の担当者が絞り込みに当たるか。'mine' で操作者が未選択（myId が null）なら当たらない */
export function assigneeMatches(assignee: { staffId: number } | null, filter: AssigneeFilter, myId: number | null): boolean {
  if (filter === 'all') return true;
  if (filter === 'none') return assignee === null;
  const target = filter === 'mine' ? myId : Number(filter.slice('staff:'.length));
  return target !== null && assignee?.staffId === target;
}

/**
 * 「担当者を選ぶ」絞り込みに出す人。台帳の全員ではなく、実際にどこかの担当になっている人だけ
 * （選んで0件になる人を並べない）。名前は台帳の今の氏名、居なければ写し。
 */
export function assigneeFilterPeople(assignees: readonly (Assignee | null)[], operators: readonly Operator[]): Assignee[] {
  const byId = new Map<number, Assignee>();
  for (const a of assignees) {
    if (a === null || byId.has(a.staffId)) continue;
    byId.set(a.staffId, { staffId: a.staffId, name: operators.find((o) => o.id === a.staffId)?.fullName ?? a.name });
  }
  const kanaOf = (id: number) => operators.find((o) => o.id === id)?.kana ?? '';
  return [...byId.values()].sort((a, b) => {
    const ka = kanaOf(a.staffId);
    const kb = kanaOf(b.staffId);
    if ((ka === '') !== (kb === '')) return ka === '' ? 1 : -1;
    return ka !== '' ? normalizeForSearch(ka).localeCompare(normalizeForSearch(kb), 'ja') : a.staffId - b.staffId;
  });
}
