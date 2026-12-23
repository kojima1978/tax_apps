/**
 * 日付だけを扱う共通処理。
 *
 * `new Date().toISOString().split('T')[0]` は UTC の日付なので、日本では朝9時まで
 * 前日になる。「今日」は必ずここの `todayInJapan` で作る。
 */

const JAPAN_DATE_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 日本時間の今日（YYYY-MM-DD）。サーバー（TZ が UTC のコンテナ）でも同じ値になる。 */
export function todayInJapan(now: Date = new Date()): string {
  return JAPAN_DATE_FORMAT.format(now);
}

interface DateParts {
  year: number;
  month: number;
  day: number;
}

/** YYYY-MM-DD を読む。実在しない日付（2月30日など）は null。 */
function parseDateParts(value: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return { year, month, day };
}

/** 生年月日と基準日から満年齢を出す。どちらかが読めない・生まれる前なら null。 */
export function calcAgeAt(birthDate: string, targetDate: string): number | null {
  const birth = parseDateParts(birthDate);
  const target = parseDateParts(targetDate);
  if (!birth || !target) return null;
  const beforeBirthday = target.month < birth.month
    || (target.month === birth.month && target.day < birth.day);
  const age = target.year - birth.year - (beforeBirthday ? 1 : 0);
  return age >= 0 ? age : null;
}

/** 今日時点の満年齢。 */
export function calcCurrentAge(birthDate: string, now: Date = new Date()): number | null {
  return calcAgeAt(birthDate, todayInJapan(now));
}

// 元号の切り替わりは日単位（令和は5月1日から）。
const ERAS = [
  { name: '令和', start: '2019-05-01', offset: 2018 },
  { name: '平成', start: '1989-01-08', offset: 1988 },
  { name: '昭和', start: '1926-12-25', offset: 1925 },
  { name: '大正', start: '1912-07-30', offset: 1911 },
  { name: '明治', start: '1868-01-25', offset: 1867 },
] as const;

/** `昭和45年4月1日` の形。読めない日付は空文字。 */
export function formatWarekiDate(value: string): string {
  const parts = parseDateParts(value);
  if (!parts) return '';
  const era = ERAS.find(item => value.slice(0, 10) >= item.start);
  if (!era) return '';
  const year = parts.year - era.offset;
  return `${era.name}${year === 1 ? '元' : year}年${parts.month}月${parts.day}日`;
}
