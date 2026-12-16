// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrintGuideModal } from "@/components/dashboard-modals";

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
