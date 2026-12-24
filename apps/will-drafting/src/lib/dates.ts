/** 日付はすべて `YYYY-MM-DD` の文字列。空は ''。 */

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 実在する日付か（2026-02-30 を通さない） */
export function isRealDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return year >= 1000 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const WAREKI = new Intl.DateTimeFormat('ja-JP-u-ca-japanese', {
  era: 'long',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  timeZone: 'UTC',
});

/** 令和8年12月25日。1年は「元年」。明治6年より前は旧暦なので西暦のまま出す */
export function toWareki(value: string): string {
  if (!isRealDate(value)) return '';
  const [year, month, day] = value.split('-').map(Number);
  if (value < '1873-01-01') return `${year}年${month}月${day}日`;
  const parts = WAREKI.formatToParts(new Date(Date.UTC(year, month - 1, day)));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  const eraYear = part('year');
  return `${part('era')}${eraYear === '1' ? '元' : eraYear}年${month}月${day}日`;
}

/** 満年齢。2月29日生まれは平年では3月1日に数える（文字列比較でそうなる） */
export function ageOn(birthDate: string, on: string): number | null {
  if (!isRealDate(birthDate) || !isRealDate(on)) return null;
  const years = Number(on.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return on.slice(5) >= birthDate.slice(5) ? years : years - 1;
}

/** years 年前の応当日。2月29日は2月28日へ寄せる */
export function yearsBefore(date: string, years: number): string {
  const shifted = `${String(Number(date.slice(0, 4)) - years).padStart(4, '0')}${date.slice(4)}`;
  return isRealDate(shifted) ? shifted : `${shifted.slice(0, 5)}02-28`;
}
