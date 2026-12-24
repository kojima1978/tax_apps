/**
 * 割合と金額の計算に使う分数。小数に直すと 1/3 などで1円ずれるので、最後まで分数で持つ。
 * 画面・DB・JSON へは出さない（bigint は JSON.stringify できない）。出すときは formatFraction / floorYen を通す。
 */
export interface Fraction {
  n: bigint;
  d: bigint;
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

export function frac(n: bigint | number, d: bigint | number = 1n): Fraction {
  let num = BigInt(n);
  let den = BigInt(d);
  if (den === 0n) throw new Error('分母が0です');
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const g = gcd(num, den) || 1n;
  return { n: num / g, d: den / g };
}

export const ZERO = frac(0);
export const ONE = frac(1);

export const add = (a: Fraction, b: Fraction): Fraction => frac(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Fraction, b: Fraction): Fraction => frac(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Fraction, b: Fraction): Fraction => frac(a.n * b.n, a.d * b.d);
export const div = (a: Fraction, b: Fraction): Fraction => frac(a.n * b.d, a.d * b.n);
export const sum = (list: Fraction[]): Fraction => list.reduce(add, ZERO);
/** a と b の大小。a が大きければ正 */
export const compare = (a: Fraction, b: Fraction): number => {
  const diff = a.n * b.d - b.n * a.d;
  return diff > 0n ? 1 : diff < 0n ? -1 : 0;
};
export const equals = (a: Fraction, b: Fraction): boolean => compare(a, b) === 0;
export const isZero = (a: Fraction): boolean => a.n === 0n;

/** 1円未満を切り捨てた円。マイナスは 0 に近い方へ切る（△の金額が1円大きくならないように） */
export const floorYen = (a: Fraction): number => Number(a.n / a.d);

/** 画面用の「1/4」。1 と 0 は整数で出す */
export function formatFraction(a: Fraction): string {
  return a.d === 1n ? String(a.n) : `${a.n}/${a.d}`;
}

/** 文案用の「4分の1」。1 は「全部」 */
export function fractionInWords(a: Fraction): string {
  return a.d === 1n ? (a.n === 1n ? '全部' : String(a.n)) : `${a.d}分の${a.n}`;
}
