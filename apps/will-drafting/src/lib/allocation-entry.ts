import { addsUpToOne, dispositionOfAsset, isWhole } from './allocation';
import { newShare } from './edit';
import { frac } from './fraction';
import type { Asset, CaseBody, Disposition, Share } from './schema';

export interface AllocationPartDraft { personId: string; ratio: string; amount: number | null }
export interface AllocationRow { id: string; assets: Asset[]; original?: Disposition; parts: AllocationPartDraft[] }

const draftsOf = (shares: Share[]) => shares.map((share) => ({ personId: share.personId, ratio: share.n === share.d ? '1' : `${share.n}/${share.d}`, amount: share.amount }));
export const newAllocationPart = (): AllocationPartDraft => ({ personId: '', ratio: '1', amount: null });

/** 同じ定めに含まれる財産は1行にまとめる。別科目にまたがっていても同じ定めを保持する。 */
export function allocationRows(body: CaseBody): AllocationRow[] {
  const found = new Set<string>();
  return body.assets.flatMap((asset): AllocationRow[] => {
    const item = dispositionOfAsset(body, asset.id);
    if (item && found.has(item.id)) return [];
    if (item) found.add(item.id);
    return [{ id: item?.id ?? asset.id, assets: item ? body.assets.filter((entry) => item.assetIds.includes(entry.id)) : [asset], original: item, parts: draftsOf(item?.shares ?? []) }];
  });
}

export const rowChanged = (row: AllocationRow) => JSON.stringify(row.parts) !== JSON.stringify(draftsOf(row.original?.shares ?? []));

/** 分数または百分率を、計算誤差のない分数に直す。 */
export function parseAllocationRatio(raw: string): { n: number; d: number } | null {
  const text = raw.normalize('NFKC').trim();
  const fraction = /^(\d+)(?:\s*\/\s*(\d+))?$/.exec(text);
  const percent = /^(\d+)(?:\.(\d{1,4}))?\s*%$/.exec(text);
  if (!fraction && !percent) return null;
  const n = fraction ? Number(fraction[1]) : Number(percent![1] + (percent![2] ?? ''));
  const d = fraction ? Number(fraction[2] ?? 1) : 100 * 10 ** (percent![2]?.length ?? 0);
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || n <= 0 || d <= 0 || n > d) return null;
  const value = frac(n, d);
  return value.n > 999999n || value.d > 999999n ? null : { n: Number(value.n), d: Number(value.d) };
}

export function equalParts(parts: AllocationPartDraft[]): AllocationPartDraft[] {
  const count = parts.filter((part) => part.amount === null).length;
  return parts.map((part) => part.amount === null ? { ...part, ratio: count === 1 ? '1' : `1/${count}` } : part);
}

export function partsProblem(parts: AllocationPartDraft[], persons: ReadonlySet<string>): string | null {
  if (parts.length > 30) return '受取人は30人までです。';
  if (parts.some((part) => !part.personId || !persons.has(part.personId))) return '受取人を選んでください。';
  if (new Set(parts.map((part) => part.personId)).size !== parts.length) return '同じ受取人が重複しています。';
  const ratios = parts.filter((part) => part.amount === null).map((part) => parseAllocationRatio(part.ratio));
  if (ratios.some((ratio) => ratio === null)) return '割合は1/2や50%の形式で入力してください。';
  if (parts.length > 0 && (ratios.length === 0 || !addsUpToOne(ratios.filter((ratio): ratio is { n: number; d: number } => ratio !== null)))) return '割合の合計を1（100%）にしてください。';
  return null;
}

export function allocationRowProblem(row: AllocationRow, persons: ReadonlySet<string>): string | null {
  if (!rowChanged(row)) return null;
  const problem = partsProblem(row.parts, persons);
  if (problem) return problem;
  const old = row.original;
  const removed = old?.shares.filter((share) => !row.parts.some((part) => part.personId === share.personId)) ?? [];
  if (removed.some((share) => share.amount !== null || share.fallback.kind !== 'none' || old?.obligations.some((obligation) => obligation.payerId === share.personId))) return '金額・予備の受取人・代償金などが設定されています。個別の詳細設定で変更してください。';
  if (old && row.parts.some((part) => {
    const previous = old.shares.find((share) => share.personId === part.personId);
    return (previous?.amount ?? null) !== part.amount;
  })) return '金額指定は個別の詳細設定で変更してください。';
  if (row.parts.length === 0 && (old?.obligations.length ?? 0) > 0) return '渡す条件が設定されています。個別の詳細設定で変更してください。';
  return null;
}

function sharesFrom(row: AllocationRow, original?: Disposition): Share[] {
  return row.parts.map((part) => {
    const previous = original?.shares.find((share) => share.personId === part.personId) ?? newShare(part.personId);
    const ratio = part.amount !== null ? { n: previous.n, d: previous.d } : parseAllocationRatio(part.ratio)!;
    return { ...previous, ...ratio, amount: part.amount };
  });
}

/** 編集した行だけ反映し、既存の定めのID・財産のまとまり・条件・予備の相手を保持する。 */
export function applyAllocationRows(body: CaseBody, rows: AllocationRow[], createId: () => string): CaseBody {
  const changed = rows.filter(rowChanged);
  const byId = new Map(changed.filter((row) => row.original).map((row) => [row.original!.id, row]));
  const dispositions = body.dispositions.flatMap((item): Disposition[] => {
    const row = byId.get(item.id);
    if (!row || isWhole(item)) return [item];
    const shares = sharesFrom(row, item);
    return item.mode === 'individual' && shares.length === 0 && item.obligations.length === 0 ? [] : [{ ...item, shares }];
  });
  const added = changed.filter((row) => !row.original && row.parts.length > 0).map((row): Disposition => ({ id: createId(), assetIds: row.assets.map((asset) => asset.id), mode: 'individual', shares: sharesFrom(row), obligations: [] }));
  return { ...body, dispositions: [...dispositions, ...added] };
}
