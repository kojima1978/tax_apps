// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrintGuideModal } from "@/components/dashboard-modals";
import { PRINT_SECTION_META } from "@/components/print-front-matter";

afterEach(cleanup);

it("選択後に再計算が必要になった早見表は印刷対象に渡さない", () => {
  const onPrint = vi.fn();
  const props = { section: "balance" as const, onClose: vi.fn(), onPrint };
  const { rerender } = render(<PrintGuideModal {...props} unavailable={{}} />);
  fireEvent.click(screen.getByRole("checkbox", { name: "相続税の早見表" }));

  rerender(<PrintGuideModal {...props} unavailable={{ "tax-quick-table": "再計算後に選択可" }} />);
  const quickTable = screen.getByRole<HTMLInputElement>("checkbox", { name: /相続税の早見表.*再計算後に選択可/ });
  expect(quickTable.disabled).toBe(true);
  expect(quickTable.checked).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "選択して印刷" }));
  expect(onPrint).toHaveBeenLastCalledWith(["balance"]);

  rerender(<PrintGuideModal {...props} unavailable={{}} />);
  fireEvent.click(screen.getByRole("button", { name: "選択して印刷" }));
  expect(onPrint).toHaveBeenLastCalledWith(["tax-quick-table", "balance"]);
});

it("選択画面の並びは印刷の順と同じで、件数は選べる資料だけを数える", () => {
  const onPrint = vi.fn();
  render(<PrintGuideModal section="balance" onClose={vi.fn()} onPrint={onPrint} unavailable={{ "secondary-inheritance": "試算後に選択可" }} />);
  const names = screen.getAllByRole("checkbox").map((box) => box.closest("label")?.querySelector("span")?.firstChild?.textContent);
  expect(names).toEqual(PRINT_SECTION_META.map(({ title }) => title));
  expect(screen.getByRole("status").textContent).toBe("1件を選択中");
  fireEvent.click(screen.getByRole("button", { name: "すべて選ぶ" }));
  expect(screen.getByRole("status").textContent).toBe(`${PRINT_SECTION_META.length - 1}件を選択中`);
  fireEvent.click(screen.getByRole("button", { name: "すべて外す" }));
  expect(screen.getByRole("button", { name: "選択して印刷" }).hasAttribute("disabled")).toBe(true);
});
