// 取込の確認（手順3）で、行の入力エラーを「なぜ読めないか・どう直すか」まで言う文にする。
// API の入力チェック（server/input.ts）は「出金額が不正な値です」だけを返すので、取込の画面では
// ファイルの値を見て理由を言い分ける（表・編集ダイアログ・確定前の確認・記録の CSV で同じ文）

import { parseAmountValue } from '../../../server/input';
import { parseEralessDate } from '../../../server/lib/import/eralessDates';
import { num } from '../../lib/format';

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// 読めない金額。小数・数字以外の文字・数字が無い・大きすぎる、を言い分ける
export function amountError(label: string, raw: string): string {
  const value = raw.trim();
  const text = value.normalize('NFKC');
  if (parseAmountValue(value, label, null).ok) return '';
  if (/^[+-]?[\d,]+$/.test(text)) return `${label}「${value}」が大きすぎます（21億円まで）`;
  if (/\d\.\d/.test(text)) return `${label}「${value}」に小数があります。円単位の整数にしてください`;
  if (!/\d/.test(text)) return `${label}「${value}」は金額ではありません（列ずれ・読み違いの疑い）。通帳の金額を入力してください`;
  const others = [...new Set(text.replace(/[\d,\s+-]/g, ''))].join('');
  return `${label}「${value}」に数字以外の文字「${others}」があります。数字だけにしてください`;
}

// 読めない日付。月・日が実在しない、元号が無い、それ以外、を言い分ける
export function dateError(raw: string): string {
  const value = raw.trim();
  const md = /(\d{1,2})\D+(\d{1,2})\D*$/.exec(value.normalize('NFKC'));
  if (md) {
    const month = Number(md[1]);
    const day = Number(md[2]);
    if (month < 1 || month > 12) return `日付「${value}」の月が${month}です（1〜12月）。通帳で日付を確かめて入力してください`;
    if (day < 1 || day > DAYS_IN_MONTH[month - 1]!) {
      return `日付「${value}」は実在しない日です（${month}月は${DAYS_IN_MONTH[month - 1]}日まで）。通帳で日付を確かめて入力してください`;
    }
    if (month === 2 && day === 29) return `日付「${value}」は実在しない日です（2月29日の無い年）。通帳で日付を確かめて入力してください`;
  }
  if (parseEralessDate(value)) return `日付「${value}」に元号がありません。上の「元号の無い日付」でまとめて選ぶか、日付を入力してください`;
  return `日付「${value}」を日付として読めません。「2025/04/01」や「R7.4.1」の形で入力してください`;
}

// 半角カナの濁点（ﾞ）が「"」に崩れた摘要を直した文字。直すところが無ければ null
export function dakutenFix(description: string): string | null {
  const fixed = description.replace(/([ｦ-ﾝ])"ﾞ?/g, '$1ﾞ');
  return fixed === description ? null : fixed;
}

// 記載の残高と計算の残高の差を言う（記載が読めなければそのまま出す）
export function balanceError(balance: string, calcBalance: number): string {
  const written = parseAmountValue(balance.trim(), '残高', null);
  if (!written.ok || written.value === null) {
    return `残高が合いません：記載 ${balance.trim() || '空欄'}・計算 ${num(calcBalance)}円`;
  }
  const diff = written.value - calcBalance;
  return `残高が合いません：記載 ${num(written.value)}円・計算 ${num(calcBalance)}円（記載が${num(Math.abs(diff))}円${diff > 0 ? '多い' : '少ない'}）`;
}

// 重複の印の理由と、この行がどうなるか（表の「重複除外／重複取込」の札だけでは何と重なったか分からない）
export function duplicateReason(dup: 'high' | 'low', skipDuplicates: boolean): string {
  const match = dup === 'high'
    ? 'この口座に登録済みの取引と、日付・出金・入金・摘要・残高がすべて同じです'
    : 'この口座に登録済みの取引と、日付・出金・入金・摘要が同じです（残高は違うので、同じ日の別の取引かもしれません）';
  return `${match}。${skipDuplicates
    ? '取込設定が「重複を除く」なので取り込みません。別の取引なら「取込設定」で「重複も取り込む」を選んでください（重複の行すべてが対象）'
    : '取込設定が「重複も取り込む」なので取り込みます。同じ取引なら二重計上になります'}`;
}
