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
const saveButton = () => fireEvent.click(screen.getByRole("button", { name: /^(保存|確定)して閉じる$/ }));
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
  const {container} = render(<GiftAdjustmentsSection snapshot={{ ...snapshot, giftAdjustments: { assets: [asset], taxes: [] } }} members={[{ ...members[0], name: "改名後" }]} onSave={async () => "更新が競合しています。"} />);
  expect(container.querySelector(".gift-screen-table")?.textContent).toContain("改名後"); open();
  fireEvent.change(screen.getByLabelText("贈与額合計（円）"), { target: { value: "200" } }); saveButton();
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "更新が競合しています。");
  expect((screen.getByLabelText("贈与額合計（円）") as HTMLInputElement).value).toBe("200");
});
it("既存の複数財産を年間合計1行で表示し、年の変更でIDと金額を失わない", async () => {
  const save=vi.fn().mockResolvedValue(null);
  const second={...asset,id:"00000000-0000-4000-8000-000000000002",name:"既存株式",giftDate:"2025-08-01",giftValueJpy:200};
  const tax={id:"00000000-0000-4000-8000-000000000003",familyMemberId:10,year:2025,regime:"CALENDAR" as const,taxCreditJpy:50,note:"既存税額メモ"};
  const {container}=render(<GiftAdjustmentsSection snapshot={{...snapshot,giftAdjustments:{assets:[asset,second],taxes:[tax]}}} members={members} onSave={save}/>);
  expect(container.querySelectorAll(".gift-screen-table table")).toHaveLength(1);expect(container.querySelectorAll(".gift-screen-table tbody tr")).toHaveLength(1);
  open();expect((screen.getByLabelText("贈与額合計（円）") as HTMLInputElement).value).toBe("300");
  expect(container.querySelector('input[type="date"]')).toBeNull();expect(screen.queryByLabelText("税額メモ")).toBeNull();expect(screen.queryByLabelText("財産メモ")).toBeNull();
  fireEvent.change(screen.getByLabelText("贈与時期"),{target:{value:"2024"}});saveButton();await waitFor(()=>expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0].assets).toEqual([{...asset,giftDate:"2024-01-01"},{...second,giftDate:"2024-01-01"}]);expect(save.mock.calls[0][0].taxes).toEqual([{...tax,year:2024}]);
});
it("合計の修正は他の年を変えず、削除予定は元に戻せる", async () => {
  const save=vi.fn().mockResolvedValue(null);const old={...asset,id:"00000000-0000-4000-8000-000000000002",giftDate:"2024-06-01"};
  render(<GiftAdjustmentsSection snapshot={{...snapshot,giftAdjustments:{assets:[asset,old],taxes:[]}}} members={members} onSave={save}/>);open();
  fireEvent.change(screen.getAllByLabelText("贈与額合計（円）")[0],{target:{value:"200"}});
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  const remove = screen.getByRole("button", { name: "2行目を削除" });
  fireEvent.click(remove);
  expect(screen.queryByRole("button", { name: "元に戻す" })).toBeNull();
  fireEvent.click(remove);
  confirm.mockRestore();
  fireEvent.click(screen.getByRole("button",{name:"元に戻す"}));saveButton();await waitFor(()=>expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0].assets).toContainEqual(old);expect(save.mock.calls[0][0].assets).toContainEqual({...asset,giftValueJpy:200});
});
it("まとめて入力で贈与の行を入れ替え、確定した順で保存する", async () => {
  const save = vi.fn().mockResolvedValue(null);
  const older = { ...asset, id: "00000000-0000-4000-8000-000000000002", giftDate: "2024-06-01" };
  render(<GiftAdjustmentsSection snapshot={{ ...snapshot, giftAdjustments: { assets: [asset, older], taxes: [] } }} members={members} onSave={save} />);
  open();
  const handle = screen.getByRole("button", { name: "2行目の並び替え" });
  expect(handle.closest("td")?.querySelector('select[aria-label="受贈者"]')).toBeTruthy();
  expect(screen.queryByRole("button", { name: /行目を(上|下)へ移動/ })).toBeNull();
  fireEvent.keyDown(handle, { key: " " });
  fireEvent.keyDown(handle, { key: "ArrowUp" });
  fireEvent.keyDown(handle, { key: " " });
  expect(screen.getAllByRole("combobox", { name: "受贈者" })[0].closest(".is-moved-row")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe("2行目を1行目に移動しました");
  fireEvent.click(screen.getByRole("button", { name: "確定して閉じる" }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0].assets.map((item: typeof asset) => item.id)).toEqual([older.id, asset.id]);
});
it("暦年の新規候補は当年から7年前、精算課税は古い年も指定できる", () => {
  render(<GiftAdjustmentsSection snapshot={snapshot} members={members} onSave={async()=>null}/>);open();fireEvent.click(screen.getByRole("button",{name:"入力行を追加"}));
  const year=screen.getByLabelText("贈与時期") as HTMLSelectElement;expect([...year.options].map(o=>o.value)).toEqual(["2026","2025","2024","2023","2022","2021","2020","2019"]);
  fireEvent.change(screen.getByLabelText("課税方式"),{target:{value:"SETTLEMENT"}});fireEvent.change(year,{target:{value:"older"}});expect(screen.getByLabelText("贈与年（西暦）")).toBeTruthy();
});

it("コピーは別IDで作り、操作をコピー・削除の順にする", async () => {
  const save=vi.fn().mockResolvedValue(null);
  const tax={id:"00000000-0000-4000-8000-000000000003",familyMemberId:10,year:2025,regime:"CALENDAR" as const,taxCreditJpy:50,note:""};
  const {container}=render(<GiftAdjustmentsSection snapshot={{...snapshot,giftAdjustments:{assets:[asset],taxes:[tax]}}} members={members} onSave={save}/>);open();
  expect([...container.querySelectorAll('.gift-entry-actions button')].map(b=>b.getAttribute('aria-label'))).toEqual(["1行目をコピー","1行目を削除"]);
  fireEvent.click(screen.getByRole('button',{name:'1行目をコピー'}));
  fireEvent.change(screen.getAllByLabelText('贈与時期')[1],{target:{value:'2024'}});
  saveButton();await waitFor(()=>expect(save).toHaveBeenCalledOnce());
  const result=save.mock.calls[0][0];expect(result.assets.map((a:{giftDate:string})=>a.giftDate)).toEqual(['2025-04-01','2024-01-01']);
  expect(new Set(result.assets.map((a:{id:string})=>a.id)).size).toBe(2);expect(result.assets[0]).toEqual(asset);
  expect(new Set(result.taxes.map((t:{id:string})=>t.id)).size).toBe(2);
});

it("同じ人・年・方式のコピーは3種類の金額を合算して保存する", async () => {
  const save=vi.fn().mockResolvedValue(null);const tax={id:"00000000-0000-4000-8000-000000000003",familyMemberId:10,year:2025,regime:"CALENDAR" as const,taxCreditJpy:50,note:""};
  render(<GiftAdjustmentsSection snapshot={{...snapshot,giftAdjustments:{assets:[asset],taxes:[tax]}}} members={members} onSave={save}/>);open();
  fireEvent.click(screen.getByRole('button',{name:'1行目をコピー'}));saveButton();await waitFor(()=>expect(save).toHaveBeenCalledOnce());
  const result=save.mock.calls[0][0];expect(result.assets).toEqual([{...asset,giftValueJpy:200,additionJpy:200}]);expect(result.taxes).toEqual([{...tax,taxCreditJpy:100}]);
});

it("印刷は年度から人の順に並べ、同年の複数財産を合計で表示する", () => {
  const rows=[{...asset,giftDate:'2024-04-01'}, {...asset,id:'00000000-0000-4000-8000-000000000002',familyMemberId:20}, {...asset,id:'00000000-0000-4000-8000-000000000003'}, {...asset,id:'00000000-0000-4000-8000-000000000004',giftValueJpy:200}];
  const {container}=render(<GiftAdjustmentsSection snapshot={{...snapshot,giftAdjustments:{assets:rows,taxes:[]}}} members={[...members,{id:20,name:'受贈者B'} as FamilyMember]} printDetail/>);
  const printed=[...container.querySelectorAll('.gift-print-table tbody tr')];
  expect(printed.map(row=>[row.children[1].textContent,row.children[2].textContent])).toEqual([['2025年','受贈者'],['2025年','受贈者B'],['2024年','受贈者']]);
  expect(printed[0].children[4].textContent).toBe('300');
});


it("詳細は選んだ行を並び替え、まとめて入力と個別編集から保存できる", async () => {
  const save=vi.fn().mockResolvedValue(null);
  const second={...asset,id:'00000000-0000-4000-8000-000000000002',giftDate:'2024-01-01'};
  const {container}=render(<GiftAdjustmentsSection snapshot={{...snapshot,giftAdjustments:{assets:[asset,second],taxes:[]}}} members={members} onSave={save} detailPage/>);
  const headers=[...container.querySelectorAll('.gift-screen-table thead th')].map(th=>th.textContent);
  expect(headers[0]).toBe('No.');expect(headers.at(-1)).toBe('修正');
  fireEvent.click(screen.getByRole('checkbox',{name:/^No.2 /}));
  fireEvent.click(screen.getByRole('button',{name:'上へ移動'}));
  await waitFor(()=>expect(save).toHaveBeenCalledOnce());expect(save.mock.calls[0][0].assets).toEqual([second,asset]);
  fireEvent.click(screen.getByRole('button',{name:'1行目を修正'}));
  expect(screen.getAllByLabelText('受贈者')).toHaveLength(1);
  expect(screen.queryByRole('button',{name:'入力行を追加'})).toBeNull();
  fireEvent.change(screen.getByLabelText('贈与額合計（円）'),{target:{value:'200'}});saveButton();
  await waitFor(()=>expect(save).toHaveBeenCalledTimes(2));expect(save.mock.calls[1][0].assets).toContainEqual(second);
  fireEvent.click(screen.getByRole('button',{name:'まとめて入力'}));expect(screen.getAllByLabelText('受贈者')).toHaveLength(2);
});

it("個別追加と確認後の削除は他の年度の明細を保つ", async () => {
  const save=vi.fn().mockResolvedValue(null);
  render(<GiftAdjustmentsSection snapshot={{...snapshot,giftAdjustments:{assets:[asset],taxes:[]}}} members={members} onSave={save} detailPage/>);
  fireEvent.click(screen.getByRole('button',{name:'生前贈与・贈与税を追加'}));
  fireEvent.change(screen.getByLabelText('受贈者'),{target:{value:'10'}});
  fireEvent.change(screen.getByLabelText('贈与額合計（円）'),{target:{value:'200'}});
  fireEvent.change(screen.getByLabelText('加算対象額（円）'),{target:{value:'0'}});saveButton();
  await waitFor(()=>expect(save).toHaveBeenCalledOnce());expect(save.mock.calls[0][0].assets).toContainEqual(asset);expect(save.mock.calls[0][0].assets).toHaveLength(2);
  fireEvent.click(screen.getByRole('checkbox',{name:/^No.1 /}));fireEvent.click(screen.getByRole('button',{name:'削除'}));expect(save).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button',{name:'削除する'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(2));expect(save.mock.calls[1][0]).toEqual({assets:[],taxes:[]});
});

it("加算対象額0円・控除9,000円を画面から保存する", async () => {
  const save = vi.fn().mockResolvedValue(null);
  render(<GiftAdjustmentsSection snapshot={snapshot} members={members} onSave={save} />); open();
  fireEvent.click(screen.getByRole("button", { name: "入力行を追加" }));
  fireEvent.change(screen.getByLabelText("受贈者"), { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("贈与時期"), { target: { value: "2024" } });
  fireEvent.change(screen.getByLabelText("贈与額合計（円）"), { target: { value: "200000" } });
  fireEvent.change(screen.getByLabelText("加算対象額（円）"), { target: { value: "0" } });
  fireEvent.change(screen.getByLabelText("控除対象贈与税額（円）"), { target: { value: "9000" } });
  saveButton();
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0]).toMatchObject({
    assets: [{ familyMemberId: 10, giftDate: "2024-01-01", giftValueJpy: 200_000, additionJpy: 0 }],
    taxes: [{ familyMemberId: 10, year: 2024, taxCreditJpy: 9_000 }],
  });
});
