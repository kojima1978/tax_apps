// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GiftAdjustmentsSection } from "@/components/gift-adjustments";
import type { Snapshot } from "@/lib/portfolio-view";
import type { FamilyMember } from "@/lib/family";
afterEach(cleanup);
const snapshot = { id: 1, fiscalYear: 2026, asOfDate: "2026-12-31", updatedAt: "2026-12-01T00:00:00.000Z" } as Snapshot;
const members = [{ id: 10, name: "受贈者" }] as FamilyMember[];
const asset = { id: "00000000-0000-4000-8000-000000000001", name: "既存の贈与預金", giftDate: "2025-04-01", familyMemberId: 10, regime: "CALENDAR" as const, giftValueJpy: 100, additionJpy: 100, note: "既存メモ" };
const open = () => fireEvent.click(screen.getByRole("button", { name: "生前贈与・贈与税を登録・編集" }));
const saveButton = () => fireEvent.click(screen.getByRole("button", { name: "保存して閉じる" }));
it("年ごとの合計を1行で入力し、受贈者IDと対応する税額を保存する", async () => {
  const save = vi.fn().mockResolvedValue(null);
  render(<GiftAdjustmentsSection snapshot={snapshot} members={members} onSave={save} />); open();
  fireEvent.click(screen.getByRole("button", { name: "入力行を追加" }));
  fireEvent.change(screen.getByLabelText("受贈者"), { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("贈与額合計（円）"), { target: { value: "5000000" } });
  fireEvent.change(screen.getByLabelText("加算対象額（円）"), { target: { value: "4000000" } });
  fireEvent.change(screen.getByLabelText("控除対象贈与税額（円）"), { target: { value: "400000" } }); saveButton();
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0]).toMatchObject({ assets: [{ familyMemberId: 10, giftValueJpy: 5000000, additionJpy: 4000000, giftDate: "2026-01-01" }], taxes: [{ familyMemberId: 10, year: 2026, taxCreditJpy: 400000 }] });
});
it("保存失敗では入力を残し、表示名は現在の親族名から引く", async () => {
  render(<GiftAdjustmentsSection snapshot={{ ...snapshot, giftAdjustments: { assets: [asset], taxes: [] } }} members={[{ ...members[0], name: "改名後" }]} onSave={async () => "更新が競合しています。"} />);
  expect(screen.getByText("改名後")).toBeTruthy(); open();
  fireEvent.change(screen.getByLabelText("贈与額合計（円）"), { target: { value: "200" } }); saveButton();
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "更新が競合しています。");
  expect((screen.getByLabelText("贈与額合計（円）") as HTMLInputElement).value).toBe("200");
});
it("既存の複数財産を年間合計1行で表示し、年の変更でIDと金額を失わない", async () => {
  const save=vi.fn().mockResolvedValue(null);
  const second={...asset,id:"00000000-0000-4000-8000-000000000002",name:"既存株式",giftDate:"2025-08-01",giftValueJpy:200};
  const tax={id:"00000000-0000-4000-8000-000000000003",familyMemberId:10,year:2025,regime:"CALENDAR" as const,taxCreditJpy:50,note:"既存税額メモ"};
  const {container}=render(<GiftAdjustmentsSection snapshot={{...snapshot,giftAdjustments:{assets:[asset,second],taxes:[tax]}}} members={members} onSave={save}/>);
  expect(container.querySelectorAll("table")).toHaveLength(1);expect(container.querySelectorAll("tbody tr")).toHaveLength(1);
  open();expect((screen.getByLabelText("贈与額合計（円）") as HTMLInputElement).value).toBe("300");
  expect(container.querySelector('input[type="date"]')).toBeNull();expect(screen.queryByLabelText("税額メモ")).toBeNull();expect(screen.queryByLabelText("財産メモ")).toBeNull();
  fireEvent.change(screen.getByLabelText("贈与時期"),{target:{value:"2024"}});saveButton();await waitFor(()=>expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0].assets).toEqual([{...asset,giftDate:"2024-01-01"},{...second,giftDate:"2024-01-01"}]);expect(save.mock.calls[0][0].taxes).toEqual([{...tax,year:2024}]);
});
it("合計の修正は他の年を変えず、削除予定は元に戻せる", async () => {
  const save=vi.fn().mockResolvedValue(null);const old={...asset,id:"00000000-0000-4000-8000-000000000002",giftDate:"2024-06-01"};
  render(<GiftAdjustmentsSection snapshot={{...snapshot,giftAdjustments:{assets:[asset,old],taxes:[]}}} members={members} onSave={save}/>);open();
  fireEvent.change(screen.getAllByLabelText("贈与額合計（円）")[0],{target:{value:"200"}});
  fireEvent.click(screen.getByRole("button",{name:"2行目を削除"}));fireEvent.click(screen.getByRole("button",{name:"元に戻す"}));saveButton();await waitFor(()=>expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0].assets).toContainEqual(old);expect(save.mock.calls[0][0].assets).toContainEqual({...asset,giftValueJpy:200});
});
it("暦年の新規候補は当年から7年前、精算課税は古い年も指定できる", () => {
  render(<GiftAdjustmentsSection snapshot={snapshot} members={members} onSave={async()=>null}/>);open();fireEvent.click(screen.getByRole("button",{name:"入力行を追加"}));
  const year=screen.getByLabelText("贈与時期") as HTMLSelectElement;expect([...year.options].map(o=>o.value)).toEqual(["2026","2025","2024","2023","2022","2021","2020","2019"]);
  fireEvent.change(screen.getByLabelText("課税方式"),{target:{value:"SETTLEMENT"}});fireEvent.change(year,{target:{value:"older"}});expect(screen.getByLabelText("贈与年（西暦）")).toBeTruthy();
});