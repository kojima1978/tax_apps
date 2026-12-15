import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { UNCATEGORIZED } from '../lib/categories.js';

const hash = (values: unknown[]) => createHash('sha256').update(JSON.stringify(values)).digest('hex');
export const automaticSources = ['auto_classifier', 'classification_rule', 'ai_bulk', 'pattern_registration'];
export type ReviewStatus = 'new' | 'hold' | 'ignored' | 'applied';
type Group = {
  description: string; direction: string; original: string; category: string;
  status: ReviewStatus; fingerprint: string; ids: bigint[];
};

export async function aiReviewGroups(db: Prisma.TransactionClient) {
  const rows = await db.transaction.findMany({
    where: { aiCategory: { not: null } }, orderBy: { id: 'asc' },
    select: { id: true, description: true, amountOut: true, amountIn: true, aiCategory: true, category: true, aiReview: true,
      classificationChanges: { where: { revertedAt: null }, orderBy: { id: 'desc' }, take: 1, select: { source: true } } },
  });
  const grouped = new Map<string, Group>();
  const outcomes = new Map<string, Set<string>>();
  let unresolved = 0;
  for (const row of rows) {
    const original = row.aiCategory!;
    const category = row.category;
    if (category === UNCATEGORIZED) { unresolved++; continue; }
    const description = row.description?.trim().replace(/\s+/g, ' ') ?? '';
    const direction = row.amountOut && !row.amountIn ? '出金' : row.amountIn && !row.amountOut ? '入金' : '不明';
    const key = JSON.stringify([description, direction]);
    if (!outcomes.has(key)) outcomes.set(key, new Set());
    outcomes.get(key)!.add(category);
    if (category === original) continue;
    if (automaticSources.includes(row.classificationChanges[0]?.source ?? '')) continue;
    const fingerprint = hash([description, direction, original, category]);
    const status = (['hold', 'ignored', 'applied'] as const).find(s => row.aiReview === s + ':' + fingerprint) ?? 'new';
    const groupKey = status + fingerprint;
    const group = grouped.get(groupKey) ?? { description, direction, original, category, status, fingerprint, ids: [] as bigint[] };
    group.ids.push(row.id);
    grouped.set(groupKey, group);
  }
  const groups = Array.from(grouped.values(), group => ({
    ...group, count: group.ids.length,
    conflict: outcomes.get(JSON.stringify([group.description, group.direction]))!.size > 1,
    // 同じ摘要に新しい取引が加わっても、確認前の行をまとめて反映済みにしない。
    key: hash([group.fingerprint, group.status, group.ids.map(String)]),
  })).sort((a, b) => b.count - a.count);
  return { groups, unresolved };
}

export class ReviewConflict extends Error {}

export async function changeReview(tx: Prisma.TransactionClient, keys: string[], status: ReviewStatus) {
  const wanted = new Set(keys);
  const { groups } = await aiReviewGroups(tx);
  const selected = groups.filter(g => wanted.has(g.key));
  if (selected.length !== wanted.size || selected.some(g => g.status === 'applied')) throw new ReviewConflict();
  for (const group of selected) {
    await tx.transaction.updateMany({
      where: { id: { in: group.ids } },
      data: { aiReview: status === 'new' ? null : status + ':' + group.fingerprint },
    });
  }
}
