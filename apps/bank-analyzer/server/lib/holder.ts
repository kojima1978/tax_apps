// 口座の名義（被相続人／相続人）と、被相続人の口座と相続人の口座の間の資金移動の集計。
//
// 相続人の通帳も預かって、被相続人の口座から相続人の口座へ移ったお金を測る。名義の区分は
// 口座の列 holder_role（DB の CHECK で 'decedent' / 'heir' に縛る）、氏名は holder。
// 相続人は複数ありうるので、人は氏名で分ける（保存のときに normalizeHolderName で空白を揃える）。
// 区分の無い取引（口座の無いもの）は被相続人として扱う ── 列を足す前と見え方を変えないため。

import { normalizePersonNameSpacing } from '../shared/person-name/personName.js';
import type { GiftAdditionPeriod } from './inheritanceReview.js';

export const HOLDER_ROLES = ['decedent', 'heir'] as const;
export type HolderRole = (typeof HOLDER_ROLES)[number];

export const HOLDER_ROLE_LABEL: Record<HolderRole, string> = { decedent: '被相続人', heir: '相続人' };

export const isHolderRole = (v: unknown): v is HolderRole => HOLDER_ROLES.includes(v as HolderRole);

// 読めない値・無い値は被相続人（古いバックアップ・区分を入れていない口座）
export const holderRoleOf = (v: unknown): HolderRole => (isHolderRole(v) ? v : 'decedent');

// 氏名の空白を揃える（姓と名の間は全角スペース1つ。shared/person-name と同じ規則）
export const normalizeHolderName = (v: string): string => normalizePersonNameSpacing(v);

export const HOLDER_NAME_MAX = 255;

// CSV の「名義」の列（相続人 山田　花子 ／ 被相続人）。被相続人の氏名は入っていれば添える
export const holderLabel = (role: HolderRole, holder: string | null): string => (holder ? `${HOLDER_ROLE_LABEL[role]} ${holder}` : HOLDER_ROLE_LABEL[role]);

// 口座の名義の入力を確かめる。相続人は氏名が必須（DB の CHECK と同じ条件）
export function validateHolder(role: unknown, name: unknown): { ok: true; role: HolderRole; holder: string | null } | { ok: false; error: string } {
  if (!isHolderRole(role)) return { ok: false, error: '名義の区分が正しくありません' };
  if (name !== null && name !== undefined && typeof name !== 'string') return { ok: false, error: '名義人の氏名が正しくありません' };
  const holder = normalizeHolderName(name ?? '');
  if (holder.length > HOLDER_NAME_MAX) return { ok: false, error: `名義人の氏名は${HOLDER_NAME_MAX}文字以内で入力してください` };
  if (role === 'heir' && holder === '') return { ok: false, error: '相続人の口座は名義人の氏名を入力してください' };
  return { ok: true, role, holder: holder === '' ? null : holder };
}

// ---------------------------------------------------------------------------
// 資金移動の向き
// ---------------------------------------------------------------------------

//   to_heir   … 被相続人の口座 → 相続人の口座（生前贈与・名義預金の検討の材料）
//   from_heir … 相続人の口座 → 被相続人の口座（戻し）
//   heirs     … 相続人の口座どうし（被相続人の財産の動きではないので集計に入れない）
//   decedent  … 被相続人の口座どうし（今までの資金移動）
export const TRANSFER_DIRECTIONS = ['to_heir', 'from_heir', 'heirs', 'decedent'] as const;
export type TransferDirection = (typeof TRANSFER_DIRECTIONS)[number];

export const TRANSFER_DIRECTION_LABEL: Record<TransferDirection, string> = {
  to_heir: '被相続人 → 相続人',
  from_heir: '相続人 → 被相続人',
  heirs: '相続人どうし',
  decedent: '被相続人の口座の間',
};

type RoleEnd = { holderRole: HolderRole };

export function transferDirection(p: { source: RoleEnd; destination: RoleEnd }): TransferDirection {
  const from = p.source.holderRole;
  const to = p.destination.holderRole;
  if (from === 'decedent') return to === 'heir' ? 'to_heir' : 'decedent';
  return to === 'heir' ? 'heirs' : 'from_heir';
}

// ---------------------------------------------------------------------------
// 相続人ごと・暦年ごとの集計
// ---------------------------------------------------------------------------

export type HeirYearRow = {
  year: number;
  received: number; // 被相続人の口座から受け取った額
  receivedCount: number;
  returned: number; // 被相続人の口座へ戻した額
  returnedCount: number;
  net: number; // 受取 − 戻し
  inPeriod: number; // 受取のうち加算対象期間（相続開始日まで）の分
  afterStart: number; // 受取のうち相続開始日より後の分（贈与ではない。遺産の分け方・引出しの検討に）
};

export type HeirTotals = Omit<HeirYearRow, 'year'>;

export type HeirSummary = HeirTotals & {
  holder: string;
  years: HeirYearRow[];
  receivedIds: number[]; // 受取の出金側（被相続人の口座の取引。質問候補に入れるのはこちら）
};

export type HeirTransferSummary = {
  period: GiftAdditionPeriod | null; // 基準日が無ければ null（期間の印は付けない）
  heirs: HeirSummary[];
  total: HeirTotals;
  // 相続人の口座どうしの移動（集計に入れず、件数と合計だけ）
  betweenHeirs: { count: number; total: number };
};

const emptyTotals = (): HeirTotals => ({ received: 0, receivedCount: 0, returned: 0, returnedCount: 0, net: 0, inPeriod: 0, afterStart: 0 });

function add(t: HeirTotals, kind: 'received' | 'returned', amount: number, date: string, period: GiftAdditionPeriod | null, referenceDate: string | null) {
  if (kind === 'received') {
    t.received += amount;
    t.receivedCount++;
    if (period && date >= period.start && date <= period.end) t.inPeriod += amount;
    if (referenceDate && date > referenceDate) t.afterStart += amount;
  } else {
    t.returned += amount;
    t.returnedCount++;
  }
  t.net = t.received - t.returned;
}

type HolderEnd = { id: number; date: string; amount: number; holderRole: HolderRole; holder: string | null };

// 相続人の名前は口座の holder。受取は相続人側（入金）の日付、戻しは相続人側（出金）の日付で年を決める
export function heirTransferSummary(
  pairs: readonly { source: HolderEnd; destination: HolderEnd }[],
  referenceDate: string | null,
  period: GiftAdditionPeriod | null,
): HeirTransferSummary {
  const heirs = new Map<string, { totals: HeirTotals; years: Map<number, HeirYearRow>; receivedIds: number[] }>();
  const total = emptyTotals();
  const betweenHeirs = { count: 0, total: 0 };

  const bucket = (holder: string) => {
    let h = heirs.get(holder);
    if (!h) heirs.set(holder, (h = { totals: emptyTotals(), years: new Map(), receivedIds: [] }));
    return h;
  };

  for (const p of pairs) {
    const dir = transferDirection(p);
    if (dir === 'heirs') {
      betweenHeirs.count++;
      betweenHeirs.total += p.source.amount;
      continue;
    }
    if (dir === 'decedent') continue;
    const kind = dir === 'to_heir' ? 'received' : 'returned';
    const heirEnd = dir === 'to_heir' ? p.destination : p.source;
    // 金額は被相続人の口座の側（受取は出金額、戻しは入金額）。手数料の差は相続人側の負担なので
    const amount = dir === 'to_heir' ? p.source.amount : p.destination.amount;
    const h = bucket(heirEnd.holder ?? '');
    const year = Number(heirEnd.date.slice(0, 4));
    let y = h.years.get(year);
    if (!y) h.years.set(year, (y = { year, ...emptyTotals() }));
    add(y, kind, amount, heirEnd.date, period, referenceDate);
    add(h.totals, kind, amount, heirEnd.date, period, referenceDate);
    add(total, kind, amount, heirEnd.date, period, referenceDate);
    if (kind === 'received') h.receivedIds.push(p.source.id);
  }

  const list = [...heirs.entries()]
    .map(([holder, h]): HeirSummary => ({
      holder,
      ...h.totals,
      years: [...h.years.values()].sort((a, b) => a.year - b.year),
      receivedIds: h.receivedIds,
    }))
    // 受け取った額の多い人から（同額は氏名の順）
    .sort((a, b) => b.received - a.received || (a.holder < b.holder ? -1 : a.holder > b.holder ? 1 : 0));
  return { period, heirs: list, total, betweenHeirs };
}

// 組を向きで絞る（資金移動フローの絞り込み）
export const filterByDirection = <P extends { source: RoleEnd; destination: RoleEnd }>(pairs: readonly P[], dirs: readonly TransferDirection[]): P[] =>
  dirs.length === 0 ? [...pairs] : pairs.filter((p) => dirs.includes(transferDirection(p)));
