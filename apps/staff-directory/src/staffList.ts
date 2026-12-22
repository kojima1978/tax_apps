import type { Affiliation, Staff } from './types';

// 社員一覧の「未入力」の絞り込み（URL の ?missing=kana など）と、部署の小見出し・「次の人」の決め方。
// 画面から切り離して、並び・絞り込みの答えをテストで確かめられるようにしている

export const MISSING_KEYS = ['kana', 'employeeNo', 'mobile'] as const;
export type MissingKey = (typeof MISSING_KEYS)[number];

export const MISSING_LABEL: Record<MissingKey, string> = {
  kana: 'フリガナ未入力',
  employeeNo: '社員番号未入力',
  mobile: '携帯未入力',
};

export function parseMissing(v: string | null): MissingKey | null {
  return MISSING_KEYS.find((k) => k === v) ?? null;
}

// フリガナは姓の読みが無いか、名があるのに名の読みが無ければ未入力（名の無い人に名の読みは求めない）。
// 社員番号は一覧に出している主所属の番号
export function isMissing(s: Staff, key: MissingKey): boolean {
  switch (key) {
    case 'kana':
      return s.familyKana === '' || (s.givenName !== '' && s.givenKana === '');
    case 'employeeNo':
      return !s.employeeNo;
    case 'mobile':
      return s.mobilePhone === '';
  }
}

export function countMissing(rows: Staff[]): Record<MissingKey, number> {
  const counts = { kana: 0, employeeNo: 0, mobile: 0 };
  for (const s of rows) for (const k of MISSING_KEYS) if (isMissing(s, k)) counts[k]++;
  return counts;
}

// 一覧の列のうち、出す人が全員空なら列ごと出さないもの（空の列が並ぶと、狭い画面では氏名や所属が押し出される。
// 空であることは「○○未入力」のチップが伝える）
export const OPTIONAL_COLUMNS = {
  employeeNo: (s: Staff) => !!s.employeeNo,
  kana: (s: Staff) => s.nameKana !== '',
  mobile: (s: Staff) => s.mobilePhone !== '',
} as const;
export type OptionalColumn = keyof typeof OPTIONAL_COLUMNS;

/** 1人でも値のある列。絞り込みのたびに列が出入りしないよう、絞り込む前の全員を渡すこと */
export function filledColumns(all: Staff[]): Set<OptionalColumn> {
  return new Set((Object.keys(OPTIONAL_COLUMNS) as OptionalColumn[]).filter((k) => all.some(OPTIONAL_COLUMNS[k])));
}

// 部署の小見出しを入れる位置。主所属の会社・部署が前の行と変わったところに入れる
export type StaffGroup = { key: string; companyName: string | null; departmentName: string | null; staff: Staff[] };

export function groupByDepartment(rows: Staff[]): StaffGroup[] {
  const groups: StaffGroup[] = [];
  for (const s of rows) {
    const key = `${s.companyId ?? ''}/${s.departmentId ?? ''}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.staff.push(s);
    else groups.push({ key, companyName: s.companyName, departmentName: s.departmentName, staff: [s] });
  }
  return groups;
}

// 今の絞り込み・並びで、id の人の次の人（いなければ null）
export function nextStaffId(rows: Staff[], id: number): number | null {
  const i = rows.findIndex((s) => s.id === id);
  return i >= 0 && i + 1 < rows.length ? rows[i + 1].id : null;
}

// 部署の絞り込み: '' = すべて、'none' = 未所属（会社を選んでいればその会社の中で）、それ以外は部署 id
export const NO_DEPARTMENT = 'none';

// 会社・部署の絞り込みは主所属に限らず、どれか1つの所属が当たれば出す（兼務先からも探せるように）
export function matchesAffiliation(s: Staff, company: string, department: string): boolean {
  const inCompany = (a: Affiliation) => company === '' || String(a.companyId) === company;
  if (department === '') return company === '' || s.affiliations.some(inCompany);
  if (department === NO_DEPARTMENT) {
    return company === ''
      ? s.affiliations.every((a) => a.departmentId === null)
      : s.affiliations.some((a) => inCompany(a) && a.departmentId === null);
  }
  return s.affiliations.some((a) => String(a.departmentId) === department);
}

// 部署の選択肢に添える人数。キーは絞り込みの値と同じ（部署 id の文字列・NO_DEPARTMENT）。
// 兼務の人は所属する部署それぞれに数える（選んだときに出る人数と合わせる）。
// 部署は会社をまたがないので、会社で絞っていても部署の数え方は変わらない（未所属だけ会社に左右される）
export function countByDepartment(rows: Staff[], company: string): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (k: string) => counts.set(k, (counts.get(k) ?? 0) + 1);
  for (const s of rows) {
    const ids = new Set(s.affiliations.filter((a) => a.departmentId !== null).map((a) => String(a.departmentId)));
    ids.forEach(add);
    if (matchesAffiliation(s, company, NO_DEPARTMENT)) add(NO_DEPARTMENT);
  }
  return counts;
}

// 一覧のページ送り。1ページの人数は固定（画面で変えさせない）
export const PAGE_SIZE = 50;

// ?page= の読み取り。数字でなければ1ページ目
export function parsePage(v: string | null): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

// 範囲外のページ（絞り込みで人数が減った・URL を手で書いた）は最後のページへ寄せる
export function paginate<T>(rows: T[], page: number, size = PAGE_SIZE) {
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, page), pageCount);
  const start = (current - 1) * size;
  return { page: current, pageCount, start, items: rows.slice(start, start + size) };
}

// ページ番号のボタンの並び。最初・最後・今のページの前後2つを出し、間は '…'
export function pageNumbers(current: number, pageCount: number): (number | '…')[] {
  const keep = new Set([1, pageCount]);
  for (let p = current - 2; p <= current + 2; p++) if (p >= 1 && p <= pageCount) keep.add(p);
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(p - sorted[i - 1] === 2 ? p - 1 : '…');
    out.push(p);
  });
  return out;
}
