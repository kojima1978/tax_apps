// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useTaxQuickTable } from "@/components/use-tax-quick-table";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("印刷を開き直したときは前の早見表を使わず、再計算後だけ新しい表を表示する", async () => {
  const before = "2026-12-15T00:00:00.000Z";
  const after = "2026-12-16T00:00:00.000Z";
  const fetchTable = vi.fn()
    .mockResolvedValueOnce(Response.json({ calculatedAt: before, estateValueJpy: 80_000_000 }))
    .mockResolvedValueOnce(Response.json({ error: "再計算してください" }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ calculatedAt: after, estateValueJpy: 90_000_000 }));
  vi.stubGlobal("fetch", fetchTable);
  const { result, rerender } = renderHook(
    ({ printSession, calculatedAt }) => useTaxQuickTable({ householdId: 1, snapshotId: 2, enabled: true, printSession, calculatedAt }),
    { initialProps: { printSession: 1, calculatedAt: before } },
  );

  await waitFor(() => expect(result.current.state).toBe("ready"));

  rerender({ printSession: 2, calculatedAt: before });
  expect(result.current).toEqual({ state: "loading", table: null });
  await waitFor(() => expect(result.current).toEqual({ state: "stale", table: null }));

  rerender({ printSession: 2, calculatedAt: after });
  await waitFor(() => expect(result.current.table?.estateValueJpy).toBe(90_000_000));
  expect(fetchTable).toHaveBeenCalledTimes(3);
});
