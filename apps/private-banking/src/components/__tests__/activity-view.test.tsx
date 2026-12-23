// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActivityView } from "@/components/activity-view";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("操作履歴", () => {
  it("履歴を新しい順のタイムラインとして表示する", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => [
      { id: 2, action: "CALCULATE", entityType: "TAX", summary: "相続税を再計算", actor: "システム", createdAt: "2026-10-11T01:30:00.000Z" },
      { id: 1, action: "UPDATE", entityType: "POSITION", summary: "資産明細を更新", actor: "担当者", createdAt: "2026-10-10T01:30:00.000Z" },
    ] }));
    render(<ActivityView householdId={8} householdName="架空 太郎" />);
    const items = await screen.findAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(expect.arrayContaining([
      expect.stringContaining("相続税を再計算"), expect.stringContaining("資産明細を更新"),
    ]));
    expect(items[0].textContent).toContain("計算");
    expect(items[0].textContent).not.toContain("TAX");
    expect(items[0].querySelector("time")?.getAttribute("datetime")).toBe("2026-10-11T01:30:00.000Z");
  });

  it("税額の種類が書かれていない以前の記録にも、どの税額かを補って見せる", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => [
      { id: 1, action: "CALCULATE", entityType: "TAX", summary: "相続税概算を再計算（6,320,000円）", actor: "担当者", createdAt: "2026-12-11T01:30:00.000Z" },
    ] }));
    render(<ActivityView householdId={8} householdName="架空 太郎" />);
    expect(await screen.findByText("相続税概算を再計算（加算・控除後の税額 6,320,000円）")).toBeTruthy();
  });

  it("取得失敗時は空表示とエラーを同時に示す", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(<ActivityView householdId={8} householdName="架空 太郎" />);
    expect((await screen.findByRole("alert")).textContent).toContain("操作履歴を読み込めませんでした");
    expect(screen.getByText("まだ操作履歴はありません")).toBeTruthy();
  });

  it("概要を検索し、操作種別と期間で絞り込む", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => [
      { id: 2, action: "CALCULATE", entityType: "TAX", summary: "相続税を再計算", actor: "システム", createdAt: "2026-10-11T01:30:00.000Z" },
      { id: 1, action: "UPDATE", entityType: "POSITION", summary: "資産明細を更新", actor: "担当者", createdAt: "2026-10-10T01:30:00.000Z" },
    ] }));
    render(<ActivityView householdId={8} householdName="架空 太郎" />);
    await screen.findByText("相続税を再計算");
    fireEvent.change(screen.getByRole("searchbox", { name: "検索" }), { target: { value: "資産" } });
    expect(screen.queryByText("相続税を再計算")).toBeNull();
    expect(screen.getByText("資産明細を更新")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "操作" }), { target: { value: "CALCULATE" } });
    expect(screen.getByText("該当する操作履歴はありません")).toBeTruthy();
  });
});
