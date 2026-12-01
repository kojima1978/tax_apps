// 相続税の検討（依頼22）を、案件の取引と全体の設定から組み立てる。
// 概要タブとカテゴリー別 Excel の両方がここを通る（同じ数字を出すため）。計算は lib/inheritanceReview.ts。

import type { PrismaClient } from '@prisma/client';
import { transferPairs } from '../lib/aggregate.js';
import type { HeirTransferSummary } from '../lib/holder.js';
import { heirReview, inheritanceReview, type InheritanceReview } from '../lib/inheritanceReview.js';
import type { ExportRow } from './exports.js';
import { getAppSettings } from './settings.js';

export async function buildInheritanceReview(db: PrismaClient, txs: readonly ExportRow[], referenceDate: string | null): Promise<InheritanceReview | null> {
  if (!referenceDate) return null;
  const settings = await getAppSettings(db);
  // 資金移動の組になった出金 = 案件の口座の間の移動（口座の外へ出たものではない）
  const pairs = transferPairs(txs, settings);
  const pairedIds = new Set(pairs.map((p) => p.source.id));
  return inheritanceReview(txs, referenceDate, {
    preDeathMonths: settings.preDeathMonths,
    largeThreshold: settings.largeAmountThreshold,
    pairedIds,
    pairs,
  });
}

// 資金移動タブの「相続人の口座への移動」。基準日が無くても出す（期間の列が空になるだけ）
export async function buildHeirTransfers(db: PrismaClient, txs: readonly ExportRow[], referenceDate: string | null): Promise<HeirTransferSummary | null> {
  if (!txs.some((t) => t.holderRole === 'heir')) return null;
  return heirReview(txs, transferPairs(txs, await getAppSettings(db)), referenceDate);
}
