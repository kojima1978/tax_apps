import { NO_DEPARTMENT, sectionsByDepartment, type PickerSection, type PersonLike } from '@/shared/staff-directory/assignee';

export type StaffOption<T extends PersonLike> = {
  person: T;
  sectionLabel: string;
  /** この行の上に塊の見出しを出すか（塊の先頭だけ true） */
  heading: boolean;
  showDepartment: boolean;
};

/**
 * 見出しつきの塊（自分・最近・部署ごと）を、↑↓で順に移れる1本の並びにする。
 * 同じ人が「自分」と部署の両方に出ても、それぞれ別の行として残す（どちらから選んでも同じ人）。
 * 空の塊は見出しごと出さない。
 */
export function flattenPickerSections<T extends PersonLike>(sections: readonly PickerSection<T>[]): StaffOption<T>[] {
  return sections.flatMap((section) =>
    section.people.map((person, index) => ({
      person,
      sectionLabel: section.label,
      heading: index === 0,
      showDepartment: section.showDepartment,
    })),
  );
}

export type FilterOption = { value: string; count: number };

type Filterable = PersonLike & { departmentOrder?: number | null };

/**
 * 会社の絞り込みの選択肢。台帳の表示順（部署の順の一番小さいもの）→ 名前順。会社名の無い人は選択肢にしない
 */
export function companyOptions(people: readonly Filterable[]): FilterOption[] {
  const groups = new Map<string, { count: number; order: number | null }>();
  for (const p of people) {
    if (!p.companyName) continue;
    const g = groups.get(p.companyName) ?? { count: 0, order: null };
    g.count += 1;
    const order = p.departmentOrder ?? null;
    if (order !== null && (g.order === null || order < g.order)) g.order = order;
    groups.set(p.companyName, g);
  }
  return [...groups.entries()]
    .sort(([a, ga], [b, gb]) => {
      if (ga.order !== null && gb.order !== null && ga.order !== gb.order) return ga.order - gb.order;
      if ((ga.order === null) !== (gb.order === null)) return ga.order === null ? 1 : -1;
      return a.localeCompare(b, 'ja');
    })
    .map(([value, { count }]) => ({ value, count }));
}

/** 会社で絞った人（null は全員） */
export function peopleInCompany<T extends Filterable>(people: readonly T[], company: string | null): readonly T[] {
  return company === null ? people : people.filter((p) => p.companyName === company);
}

/**
 * 部門の絞り込みの選択肢。値は部署名（無い人は「部署なし」）。並びは一覧の見出しと同じ（台帳の表示順）。
 * 会社を選んでいないとき、別の会社に同じ名前の部門があれば1つにまとめる
 */
export function departmentOptions(people: readonly Filterable[], company: string | null): FilterOption[] {
  const scoped = peopleInCompany(people, company);
  // 単一会社として並べ順を決めたいので、会社名を伏せて sectionsByDepartment に通す
  const sections = sectionsByDepartment(scoped.map((p) => ({ ...p, companyName: '' })));
  return sections.map((s) => ({ value: s.label, count: s.people.length }));
}

/** 部門で絞った人（null は全員） */
export function peopleInDepartmentName<T extends Filterable>(people: readonly T[], department: string | null): readonly T[] {
  if (department === null) return people;
  return people.filter((p) => (p.departmentName || NO_DEPARTMENT) === department);
}
