/**
 * 数値の入力欄に打たれた文字を、カンマ区切りの表示と数値に直す。
 * 全角数字・円記号・空白・カンマは受け取り、数字以外は捨てる。円未満（小数点以下）は切り捨てる。
 */
export function parseNumberText(input: string): { text: string; value: number } {
  const half = input
    .normalize('NFKC')
    .replace(/[△▲−–—ー]/g, '-')
    .replace(/[\s¥\\円,、]/g, '');
  const negative = half.startsWith('-');
  const digits = (half.split(/[.。]/)[0] ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  const sign = negative ? '-' : '';
  if (digits === '') return { text: sign, value: 0 };
  const value = Number(digits);
  return {
    text: sign + digits.replace(/\B(?=(\d{3})+$)/g, ','),
    value: negative && value !== 0 ? -value : value,
  };
}

/** 整形後の文字列で、カーソルより右にある数字の個数が同じになる位置を返す */
export function caretFromRight(text: string, digitsRight: number): number {
  let pos = text.length;
  for (let rest = digitsRight; rest > 0 && pos > 0; pos -= 1) {
    if (/\d/.test(text[pos - 1]!)) rest -= 1;
  }
  return pos;
}
