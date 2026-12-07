// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GiftAdjustmentsSection } from "@/components/gift-adjustments";
import type { Snapshot } from "@/lib/portfolio-view";
import type { FamilyMember } from "@/lib/family";
afterEach(cleanup);
const snapshot = { id: 1, fiscalYear: 2026, asOfDate: "2026-12-31", updatedAt: "2026-12-01T00:00:00.000Z" } as Snapshot;
const members = [{ id: 10, name: "受贈者" }] as FamilyMember[];
it("財産登録側で贈与明細と年別税額を入力し、受贈者IDで保存する", async () => {
  const save = vi.fn().mockResolvedValue(null);
  render(<GiftAdjustmentsSection snapshot={snapshot} members={members} onSave={save} />);
  fireEvent.click(screen.getByRole("button", { name: "生前贈与・贈与税を登録・編集" }));
  fireEvent.click(screen.getByRole("button", { name: "贈与財産を追加" }));
  fireEvent.change(screen.getByLabelText("贈与財産1 財産名"), { target: { value: "贈与した預金" } });
  fireEvent.change(screen.getByLabelText("受贈者"), { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("贈与額（円）"), { target: { value: "5000000" } });
  fireEvent.change(screen.getByLabelText("相続税への加算対象額（円）"), { target: { value: "4000000" } });
  fireEvent.click(screen.getByRole("button", { name: "贈与税額を追加" }));
  fireEvent.change(screen.getByLabelText("控除対象贈与税額（円）"), { target: { value: "400000" } });
  fireEvent.click(screen.getByRole("button", { name: "生前贈与・贈与税を保存" }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0]).toMatchObject({ assets: [{ familyMemberId: 10, giftValueJpy: 5000000, additionJpy: 4000000, giftDate: "2026-12-31" }], taxes: [{ familyMemberId: 10, year: 2026, taxCreditJpy: 400000 }] });
  expect(save.mock.calls[0][0].assets[0]).not.toHaveProperty("recipientName");
});
it("保存失敗では入力を残し、表示名は現在の親族名から引く", async () => {
  const row = { id: "00000000-0000-4000-8000-000000000001", name: "贈与預金", giftDate: "2025-01-01", familyMemberId: 10, regime: "CALENDAR" as const, giftValueJpy: 100, additionJpy: 100, note: "" };
  render(<GiftAdjustmentsSection snapshot={{ ...snapshot, giftAdjustments: { assets: [row], taxes: [] } }} members={[{ ...members[0], name: "改名後" }]} onSave={async () => "更新が競合しています。"} />);
  expect(screen.getByText("改名後")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "生前贈与・贈与税を登録・編集" }));
  fireEvent.change(screen.getByLabelText("贈与財産1 財産名"), { target: { value: "変更した財産" } });
  fireEvent.click(screen.getByRole("button", { name: "生前贈与・贈与税を保存" }));
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "更新が競合しています。");
  expect((screen.getByLabelText("贈与財産1 財産名") as HTMLInputElement).value).toBe("変更した財産");
});
