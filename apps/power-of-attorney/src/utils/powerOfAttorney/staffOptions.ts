import type { PickerSection, PersonLike } from '@/shared/staff-directory/assignee';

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
