"use client";

import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/api";
import type { TaxQuickTableState } from "@/lib/portfolio-view";
import type { TaxQuickTable } from "@/lib/tax-quick-table";

/**
 * 印刷の「相続税の早見表」の行。印刷ダイアログを開いている間だけ、表示中の年度の概算の条件で取りに行く。
 * どの年度・どの計算の行かを鍵で持ち、年度を替えたり計算し直したりした後に古い表を刷らない。
 */
export function useTaxQuickTable({ householdId, snapshotId, calculatedAt, printSession, enabled }: {
  householdId: number;
  snapshotId: number | undefined;
  calculatedAt: string | undefined;
  printSession: number;
  enabled: boolean;
}): { state: TaxQuickTableState; table: TaxQuickTable | null } {
  // ダイアログを開くたびにサーバーで判定し直す（別タブでの編集も検知する）。
  const key = snapshotId && calculatedAt ? `${householdId}:${snapshotId}:${calculatedAt}:${printSession}` : null;
  const [loaded, setLoaded] = useState<{ key: string; state: TaxQuickTableState; table: TaxQuickTable | null } | null>(null);

  useEffect(() => {
    if (!enabled || !key || loaded?.key === key) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`${API_BASE}/inheritance-tax-quick-table?householdId=${householdId}&snapshotId=${snapshotId}`, { cache: "no-store", signal: controller.signal });
        const table = response.ok ? await response.json() as TaxQuickTable : null;
        // 応答が届く前に計算し直していたら、その表は捨てる（鍵が合わなくなる）。
        if (controller.signal.aborted) return;
        const matchingTable = table?.calculatedAt === calculatedAt ? table : null;
        setLoaded({ key, state: response.status === 409 ? "stale" : matchingTable ? "ready" : "error", table: matchingTable });
      } catch {
        if (!controller.signal.aborted) setLoaded({ key, state: "error", table: null });
      }
    })();
    return () => controller.abort();
  }, [enabled, key, loaded?.key, householdId, snapshotId, calculatedAt]);

  if (!key || loaded?.key !== key) return { state: "loading", table: null };
  return { state: loaded.state, table: loaded.table };
}
