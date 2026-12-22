// 口座の名義（被相続人／相続人）と、被相続人の口座 ⇔ 相続人の口座の資金移動の集計。値はすべて架空。

import { describe, expect, it } from 'vitest';
import { transferPairs, type AnalysisTx } from '../lib/aggregate.js';
import { DEFAULT_ANALYSIS_SETTINGS } from '../lib/analyze.js';
import { filterFromQuery } from '../filterQuery.js';
import {
  filterByDirection,
  heirTransferSummary,
  holderLabel,
  holderRoleOf,
  transferDirection,
  validateHolder,
  type HolderRole,
} from '../lib/holder.js';
import { giftAdditionPeriod, inheritanceReview, type ReviewTx } from '../lib/inheritanceReview.js';

describe('名義の入力', () => {
  it('相続人は氏名が必須。空白だけも不可', () => {
    expect(validateHolder('heir', '')).toEqual({ ok: false, error: '相続人の口座は名義人の氏名を入力してください' });
    expect(validateHolder('heir', '　 ')).toMatchObject({ ok: false });
    expect(validateHolder('heir', null)).toMatchObject({ ok: false });
  });
  it('氏名の空白を揃える（姓と名の間は全角スペース1つ）', () => {
    expect(validateHolder('heir', ' ZZQ  花子 ')).toEqual({ ok: true, role: 'heir', holder: 'ZZQ 花子' });
    expect(validateHolder('heir', '架空　 花子')).toEqual({ ok: true, role: 'heir', holder: '架空　花子' });
  });
  it('被相続人は氏名が空でもよく、空は null で持つ', () => {
    expect(validateHolder('decedent', '')).toEqual({ ok: true, role: 'decedent', holder: null });
    expect(validateHolder('decedent', undefined)).toEqual({ ok: true, role: 'decedent', holder: null });
  });
  it('知らない区分・文字列でない氏名・長すぎる氏名は断る', () => {
    expect(validateHolder('spouse', '架空')).toMatchObject({ ok: false, error: '名義の区分が正しくありません' });
    expect(validateHolder('heir', 123)).toMatchObject({ ok: false });
    expect(validateHolder('heir', 'あ'.repeat(256))).toMatchObject({ ok: false });
    expect(validateHolder('heir', 'あ'.repeat(255))).toMatchObject({ ok: true });
  });
  it('読めない区分は被相続人として扱う（古いバックアップ・区分を入れていない口座）', () => {
    expect(holderRoleOf(undefined)).toBe('decedent');
    expect(holderRoleOf('xxx')).toBe('decedent');
    expect(holderRoleOf('heir')).toBe('heir');
  });
  it('CSV の名義の列', () => {
    expect(holderLabel('heir', '架空　花子')).toBe('相続人 架空　花子');
    expect(holderLabel('decedent', null)).toBe('被相続人');
  });
});

describe('資金移動の向き', () => {
  const e = (holderRole: HolderRole) => ({ holderRole });
  it('4通り', () => {
    expect(transferDirection({ source: e('decedent'), destination: e('heir') })).toBe('to_heir');
    expect(transferDirection({ source: e('heir'), destination: e('decedent') })).toBe('from_heir');
    expect(transferDirection({ source: e('heir'), destination: e('heir') })).toBe('heirs');
    expect(transferDirection({ source: e('decedent'), destination: e('decedent') })).toBe('decedent');
  });
  it('向きで絞る。何も選ばなければ全部', () => {
    const ps = [
      { source: e('decedent'), destination: e('heir') },
      { source: e('heir'), destination: e('decedent') },
      { source: e('decedent'), destination: e('decedent') },
    ];
    expect(filterByDirection(ps, [])).toHaveLength(3);
    expect(filterByDirection(ps, ['to_heir', 'from_heir'])).toEqual(ps.slice(0, 2));
  });
  it('URL の transfer_direction は知っている値だけ拾う（資金移動フロータブのときだけ）', () => {
    const f = filterFromQuery(new URLSearchParams('transfer_direction=to_heir&transfer_direction=xxx&transfer_direction=heirs'), { includeTabFilters: true });
    expect(f.transferDirection).toEqual(['to_heir', 'heirs']);
  });
});

// ---------------------------------------------------------------------------
// 集計
// ---------------------------------------------------------------------------

type End = { id: number; date: string; amount: number; holderRole: HolderRole; holder: string | null };
let nextId = 1;
const end = (holderRole: HolderRole, holder: string | null, date: string, amount: number): End => ({ id: nextId++, date, amount, holderRole, holder });
const toHeir = (holder: string, date: string, amount: number, received = amount, receivedDate = date) => ({
  source: end('decedent', null, date, amount),
  destination: end('heir', holder, receivedDate, received),
});
const fromHeir = (holder: string, date: string, amount: number, returned = amount) => ({
  source: end('heir', holder, date, amount),
  destination: end('decedent', null, date, returned),
});

describe('相続人ごと×暦年の集計', () => {
  const ref = '2026-06-15';
  const period = giftAdditionPeriod(ref); // 2023-06-15〜2026-06-15

  it('受取・戻し・差引を相続人ごと・暦年ごとに。受取の多い人から並べる', () => {
    const pairs = [
      toHeir('架空　花子', '2024-03-01', 1_000_000),
      toHeir('架空　花子', '2025-03-01', 2_000_000),
      fromHeir('架空　花子', '2025-04-01', 300_000),
      toHeir('架空　太郎', '2025-05-01', 5_000_000),
    ];
    const s = heirTransferSummary(pairs, ref, period);
    expect(s.heirs.map((h) => h.holder)).toEqual(['架空　太郎', '架空　花子']);
    const hanako = s.heirs[1]!;
    expect(hanako.years.map((y) => [y.year, y.received, y.returned, y.net])).toEqual([
      [2024, 1_000_000, 0, 1_000_000],
      [2025, 2_000_000, 300_000, 1_700_000],
    ]);
    expect(hanako).toMatchObject({ received: 3_000_000, receivedCount: 2, returned: 300_000, returnedCount: 1, net: 2_700_000 });
    expect(s.total).toMatchObject({ received: 8_000_000, returned: 300_000, net: 7_700_000 });
  });

  it('金額は被相続人の側（手数料の差は相続人側）、暦年は相続人の側の日付', () => {
    // 12/31 に出金、翌年 1/4 に入金（手数料 440 円差）
    const s = heirTransferSummary([toHeir('架空　花子', '2024-12-31', 1_000_000, 999_560, '2025-01-04')], ref, period);
    expect(s.heirs[0]!.years).toEqual([expect.objectContaining({ year: 2025, received: 1_000_000 })]);
  });

  it('戻しが受取より多ければ差引はマイナス', () => {
    const s = heirTransferSummary([toHeir('架空　花子', '2025-01-10', 100), fromHeir('架空　花子', '2025-02-10', 400)], ref, period);
    expect(s.heirs[0]!.net).toBe(-300);
  });

  it('加算対象期間の分と相続開始後の分（境目の日を含む）', () => {
    const pairs = [
      toHeir('架空　花子', '2023-06-14', 1), // 期間の前日
      toHeir('架空　花子', '2023-06-15', 10), // 期間の初日
      toHeir('架空　花子', '2026-06-15', 100), // 相続開始日（期間内・開始後ではない）
      toHeir('架空　花子', '2026-06-16', 1_000), // 相続開始の翌日
    ];
    const h = heirTransferSummary(pairs, ref, period).heirs[0]!;
    expect(h.inPeriod).toBe(110);
    expect(h.afterStart).toBe(1_000);
    expect(h.received).toBe(1_111);
  });

  it('基準日が無ければ期間の分は数えない', () => {
    const s = heirTransferSummary([toHeir('架空　花子', '2025-01-10', 100)], null, null);
    expect(s.period).toBeNull();
    expect(s.heirs[0]).toMatchObject({ received: 100, inPeriod: 0, afterStart: 0 });
  });

  it('相続人どうし・被相続人の口座の間は集計に入れない（相続人どうしは件数と合計だけ）', () => {
    const pairs = [
      { source: end('heir', '架空　花子', '2025-01-10', 500), destination: end('heir', '架空　太郎', '2025-01-10', 500) },
      { source: end('decedent', null, '2025-01-10', 700), destination: end('decedent', null, '2025-01-10', 700) },
    ];
    const s = heirTransferSummary(pairs, ref, period);
    expect(s.heirs).toEqual([]);
    expect(s.betweenHeirs).toEqual({ count: 1, total: 500 });
    expect(s.total.received).toBe(0);
  });

  it('質問候補に入れるのは受取の被相続人側の出金', () => {
    const p = toHeir('架空　花子', '2025-01-10', 100);
    const s = heirTransferSummary([p, fromHeir('架空　花子', '2025-02-10', 50)], ref, period);
    expect(s.heirs[0]!.receivedIds).toEqual([p.source.id]);
  });
});

// ---------------------------------------------------------------------------
// 判定（transferPairs）から集計まで
// ---------------------------------------------------------------------------

const atx = (over: Partial<AnalysisTx> & Pick<AnalysisTx, 'id' | 'accountId'>): AnalysisTx => ({
  date: '2025-04-01',
  description: 'ZZQ架空',
  amountOut: 0,
  amountIn: 0,
  category: '未分類',
  isFlagged: false,
  bankName: '架空銀行',
  branchName: '本店',
  accountNumber: String(over.accountId).padStart(7, '0'),
  ...over,
});

describe('相続人の口座との組の判定', () => {
  const heir = { holderRole: 'heir' as const, holder: '架空　花子' };
  const txs = [
    atx({ id: 1, accountId: 1, date: '2025-04-01', amountOut: 1_000_000 }),
    atx({ id: 2, accountId: 2, date: '2025-04-01', amountIn: 1_000_000, ...heir }),
    atx({ id: 3, accountId: 2, date: '2025-05-01', amountOut: 200_000, ...heir }),
    atx({ id: 4, accountId: 1, date: '2025-05-01', amountIn: 200_000 }),
    atx({ id: 5, accountId: 1, date: '2025-06-01', amountOut: 300_000 }),
    atx({ id: 6, accountId: 3, date: '2025-06-01', amountIn: 300_000 }),
  ];
  it('組の両側に名義が付き、向きで絞れる', () => {
    const all = transferPairs(txs, DEFAULT_ANALYSIS_SETTINGS);
    expect(all.map((p) => [p.source.id, p.destination.id, transferDirection(p)])).toEqual([
      [1, 2, 'to_heir'],
      [3, 4, 'from_heir'],
      [5, 6, 'decedent'],
    ]);
    expect(all[0]!.destination).toMatchObject({ holderRole: 'heir', holder: '架空　花子' });
    expect(transferPairs(txs, DEFAULT_ANALYSIS_SETTINGS, { transferDirection: ['to_heir'] }).map((p) => p.source.id)).toEqual([1]);
  });

  it('未処理だけに絞ると、両側とも通帳間移動に分類した組が外れる（片側だけなら残る）', () => {
    const done = txs.map((t) => ([1, 2, 3].includes(t.id) ? { ...t, category: '通帳間移動' } : t));
    expect(transferPairs(done, DEFAULT_ANALYSIS_SETTINGS, { transferPending: true }).map((p) => p.source.id)).toEqual([3, 5]);
  });

  it('相続税の検討: 生前贈与・直前の出金・口座外は被相続人の口座だけ。相続人の口座があれば4つ目を足す', () => {
    const review = (rows: ReviewTx[]) => {
      const pairs = transferPairs(rows, DEFAULT_ANALYSIS_SETTINGS);
      const pairedIds = new Set(pairs.flatMap((p) => [p.source.id, p.destination.id]));
      return inheritanceReview(rows, '2025-12-31', { preDeathMonths: 12, largeThreshold: 100_000, pairedIds, pairs });
    };
    const rt = (t: AnalysisTx): ReviewTx => ({ ...t, accountType: '普通' });
    // 相続人の口座からの現金引出し・口座外への振込は、被相続人の出金ではない
    const heirOnly = [
      atx({ id: 11, accountId: 2, date: '2025-07-01', amountOut: 500_000, description: 'ATM 引出', ...heir }),
      atx({ id: 12, accountId: 2, date: '2025-07-02', amountOut: 800_000, description: '振込 ZZQ商事', ...heir }),
      atx({ id: 13, accountId: 2, date: '2025-07-03', amountOut: 900_000, description: 'ZZQ', category: '贈与・教育費', ...heir }),
    ];
    const r = review([...txs, ...heirOnly].map(rt));
    expect(r.gift.count).toBe(0);
    expect(r.withdrawal.before.rows.map((x) => x.id)).not.toContain(11);
    expect(r.outward.rows.map((x) => x.id)).not.toContain(12);
    // 被相続人 → 相続人の振込は組になっているので口座外には出ない
    expect(r.outward.rows.map((x) => x.id)).not.toContain(1);
    expect(r.heirs?.heirs.map((h) => [h.holder, h.received, h.returned])).toEqual([['架空　花子', 1_000_000, 200_000]]);

    const noHeir = review(txs.filter((t) => t.accountId !== 2).map(rt));
    expect(noHeir.heirs).toBeNull();
  });
});
