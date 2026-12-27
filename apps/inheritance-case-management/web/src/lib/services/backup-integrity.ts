type Rec = Record<string, unknown>;
type BackupRows = Record<string, Rec[] | undefined>;

/**
 * 今の DB の制約より前に取ったバックアップを、制約に合う形へ直す。記録は消さない。
 * 直し方は migration 20261227000000_referrer_branch_and_progress_constraints と同じ。
 */
export function repairBackupRows(data: BackupRows): BackupRows {
  return { ...data, ...repairReferrers(data), caseProgress: repairProgress(data.caseProgress) };
}

/**
 * 別の会社の部門を指す紹介者を、紹介者の会社の同じ名前の部門へ付け替える（無ければ作る）。
 * 同じ会社・同じ部門の紹介者が重なったら1人にまとめ、案件をその紹介者へ移す。
 */
function repairReferrers(data: BackupRows): BackupRows {
  const branches = [...(data.companyBranches ?? [])];
  const referrers = data.referrers ?? [];
  const byId = new Map(branches.map(branch => [branch.id, branch]));
  const isMisplaced = (referrer: Rec) => {
    const branch = byId.get(referrer.branchId);
    return !!branch && branch.companyId !== referrer.companyId;
  };
  if (!referrers.some(isMisplaced)) return {};

  let nextId = Math.max(0, ...branches.map(branch => Number(branch.id))) + 1;
  const moved = referrers.map(referrer => {
    if (!isMisplaced(referrer)) return referrer;
    const wrong = byId.get(referrer.branchId)!;
    let branch = branches.find(item => item.companyId === referrer.companyId && item.name === wrong.name);
    if (!branch) {
      branch = { ...wrong, id: nextId++, companyId: referrer.companyId, active: true };
      branches.push(branch);
    }
    return { ...referrer, branchId: branch.id };
  });

  const kept = new Map<unknown, Rec>();
  const mergedInto = new Map<unknown, unknown>();
  const isActive = (row: Rec) => row.active !== false;
  const ordered = [...moved].sort((a, b) => Number(isActive(b)) - Number(isActive(a)) || Number(a.id) - Number(b.id));
  for (const referrer of ordered) {
    if (referrer.branchId == null) continue;
    const same = kept.get(referrer.branchId);
    if (same) mergedInto.set(referrer.id, same.id);
    else kept.set(referrer.branchId, referrer);
  }

  return {
    companyBranches: branches,
    referrers: moved.filter(referrer => !mergedInto.has(referrer.id)),
    cases: data.cases?.map(row => mergedInto.has(row.referrerId) ? { ...row, referrerId: mergedInto.get(row.referrerId) } : row),
  };
}

/** 同じ案件で重なった工程は、2行目以降の工程 ID だけを振り直す */
function repairProgress(progress: Rec[] | undefined): Rec[] | undefined {
  if (!progress) return progress;
  const seen = new Set<string>();
  const renamed = new Map<unknown, string>();
  const ordered = [...progress].sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0) || Number(a.id) - Number(b.id));
  for (const row of ordered) {
    const key = JSON.stringify([row.caseId, row.stepId]);
    if (seen.has(key)) renamed.set(row.id, `dup-${row.id}`);
    seen.add(key);
  }
  return renamed.size === 0 ? progress : progress.map(row => renamed.has(row.id) ? { ...row, stepId: renamed.get(row.id) } : row);
}
