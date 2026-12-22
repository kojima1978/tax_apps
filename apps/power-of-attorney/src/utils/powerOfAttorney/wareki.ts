/**
 * 委任状に刷る和暦の日付（`昭和45年3月2日`）。
 *
 * 入力は西暦（1970/3/2・1970-03-02・1970年3月2日）でも和暦（昭和45年3月2日・S45.3.2・平成元年…）でもよい。
 * 改元日の表はこちらで持たず Intl に数えさせ、和暦で打たれた日付も一度西暦へ直してから
 * Intl に刷らせ直す ── 「平成31年5月1日」のような元号違いを、表を持たずに見つけるため。
 */

export type WarekiResult = { ok: true; text: string } | { ok: false; error: string };

// 元号の元年の前年（元号年 + これ = 西暦年）
const ERAS: Record<string, { name: string; offset: number }> = {
  m: { name: '明治', offset: 1867 },
  t: { name: '大正', offset: 1911 },
  s: { name: '昭和', offset: 1925 },
  h: { name: '平成', offset: 1988 },
  r: { name: '令和', offset: 2018 },
};

const findEra = (token: string) =>
  ERAS[token.toLowerCase()] ?? Object.values(ERAS).find((era) => era.name === token);

export const ERA_NAMES = Object.values(ERAS).map((era) => era.name);

const ERA_PATTERN = /^(明治|大正|昭和|平成|令和|[mtshr])(元|\d+)[年/.-](\d{1,2})[月/.-](\d{1,2})日?$/i;
const SEIREKI_PATTERNS = [/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/, /^(\d{4})年(\d{1,2})月(\d{1,2})日$/];

// 画面の4つの欄（元号・年・月・日）をつないだ途中の形。元号年は2桁まで（4桁は西暦の「1970年3月2日」）
const DRAFT_PATTERN = /^(明治|大正|昭和|平成|令和)?(元|\d{0,2})年(\d{0,2})月(\d{0,2})日$/;

export type WarekiParts = { era: string; year: string; month: string; day: string };
const EMPTY_PARTS: WarekiParts = { era: '', year: '', month: '', day: '' };

/** UTC 0時の Date を和暦で刷る。元号年の1は「元」にする（委任状・戸籍の書き方に合わせる） */
export function formatWareki(date: Date): string {
  const parts = new Intl.DateTimeFormat('ja-JP-u-ca-japanese', {
    era: 'long',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    // 呼び出し側は UTC 0時で組む。JST で刷ると日本時間の9時より前の日付が前日に化ける
    timeZone: 'UTC',
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  const year = value('year');
  return `${value('era')}${year === '1' ? '元' : year}年${value('month')}月${value('day')}日`;
}

/** 実在する日付なら UTC 0時の Date、無ければ null（V8 は 2月31日を 3月3日へ繰り上げるので往復で比べる） */
function utcDate(year: number, month: number, day: number): Date | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

/** 実在しない日付の理由（直し方が分かるように「存在しない日付です」に添える）。西暦の年・月・日で見る */
function missingDateError(year: number, month: number, day: number): string {
  if (month < 1 || month > 12) return '存在しない日付です（月は1〜12）';
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > lastDay) return `存在しない日付です（${month}月は${lastDay}日まで）`;
  return '存在しない日付です';
}

/** 和暦で打たれた日付を読む。元号・年・月・日の形でなければ null（年月日の実在は呼び出し側が見る） */
function readEraDate(text: string) {
  const eraMatch = text.match(ERA_PATTERN);
  if (!eraMatch) return null;
  const era = findEra(eraMatch[1]);
  const eraYear = eraMatch[2] === '元' ? 1 : Number(eraMatch[2]);
  const [month, day] = [Number(eraMatch[3]), Number(eraMatch[4])];
  const date = era && eraYear >= 1 ? utcDate(era.offset + eraYear, month, day) : null;
  return { era, eraYear, month, day, date, formatted: date ? formatWareki(date) : '' };
}

/** 生年月日の欄。空なら空文字のまま通す（手書きで埋める欄として刷る） */
export function parseBirthDate(input: string): WarekiResult {
  const text = input.normalize('NFKC').replace(/\s/g, '');
  if (!text) return { ok: true, text: '' };

  // 4つの欄のどれかが空のまま（全部空なら上で通っている）
  const draft = text.match(DRAFT_PATTERN);
  if (draft && !draft[1]) return { ok: false, error: '元号を選んでください' };
  if (draft && !(draft[2] && draft[3] && draft[4])) return { ok: false, error: '年月日をそろえてください' };

  const read = readEraDate(text);
  if (read) {
    const { era, eraYear, month, day, date, formatted } = read;
    if (!era) return { ok: false, error: '元号を選んでください' };
    if (eraYear < 1) return { ok: false, error: '存在しない日付です（年は1＝元年から）' };
    if (!date) return { ok: false, error: missingDateError(era.offset + eraYear, month, day) };
    // 平成31年5月1日 → 令和元年5月1日、のように元号が変わったら打ち間違いとして返す。どの元号なら合うかも添える
    if (!formatted.startsWith(era.name)) return { ok: false, error: `元号を確認してください（その日は${formatted}）` };
    return { ok: true, text: formatted };
  }

  const match = SEIREKI_PATTERNS.map((pattern) => text.match(pattern)).find(Boolean);
  if (!match) return { ok: false, error: '1970/3/2 か 昭和45年3月2日 の形で入力してください' };
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = utcDate(year, month, day);
  if (!date) return { ok: false, error: missingDateError(year, month, day) };
  return { ok: true, text: formatWareki(date) };
}

/**
 * 元号だけが違う日付（平成31年5月1日など）なら、同じ日を正しい元号で刷った文字列（令和元年5月1日）。
 * 画面の「〜に直す」ボタンが使う。それ以外（正しい日付・実在しない日付・西暦）は null
 */
export function eraCorrection(input: string): string | null {
  const read = readEraDate(input.normalize('NFKC').replace(/\s/g, ''));
  return read?.era && read.formatted && !read.formatted.startsWith(read.era.name) ? read.formatted : null;
}

/** カレンダー（`<input type="date">` の YYYY-MM-DD）で選んだ日を和暦に。読めない値は空文字 */
export function warekiFromIsoDate(iso: string): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = match ? utcDate(Number(match[1]), Number(match[2]), Number(match[3])) : null;
  return date ? formatWareki(date) : '';
}

/** 欄の文字列を元号・年・月・日に分ける。元年は '1'。途中の形もそのまま分け、読めない文字列は全部空 */
export function splitWareki(input: string): WarekiParts {
  const draft = input.normalize('NFKC').replace(/\s/g, '').match(DRAFT_PATTERN);
  if (draft) return { era: draft[1] ?? '', year: draft[2] === '元' ? '1' : draft[2], month: draft[3], day: draft[4] };
  // 西暦など別の形で入っていたら和暦に直してから分ける
  const parsed = parseBirthDate(input);
  return parsed.ok && parsed.text ? splitWareki(parsed.text) : EMPTY_PARTS;
}

/** 4つの欄をつなぐ。全部空なら空文字（手書きの欄）。揃っているかは parseBirthDate が見る */
export function joinWareki(parts: WarekiParts): string {
  const { era, year, month, day } = parts;
  return [era, year, month, day].some(Boolean) ? `${era}${year}年${month}月${day}日` : '';
}

/** 照合用の西暦年。日付として読めないときは null */
export function seirekiYearOf(input: string): number | null {
  const parsed = parseBirthDate(input);
  if (!parsed.ok || !parsed.text) return null;
  const { era, year } = splitWareki(parsed.text);
  const found = findEra(era);
  return found ? found.offset + Number(year) : null;
}
