// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BenefitRecipientSelect } from "../benefit-recipient-select";
import { benefitDrafts, benefitValues } from "../bulk-benefit-recipients";

afterEach(cleanup);
it("表で編集する下書きでも受取人IDと取り分を保持する", () => {
  const rows = [{ recipient: "親族", familyMemberId: 11, numerator: 1, denominator: 2 }, { recipient: "別の親族", familyMemberId: 12, numerator: 1, denominator: 2 }];
  expect(benefitValues(benefitDrafts(rows))).toEqual(rows);
});
it("同姓同名の受取人を別IDで選択し、改名しても選択を維持する", () => {
  const onSelect = vi.fn();
  const members = [{ id: 11, name: "同じ名前", relationship: "CHILD" }, { id: 12, name: "同じ名前", relationship: "SIBLING" }];
  const { rerender } = render(<BenefitRecipientSelect aria-label="受取人" selection={{ recipient: "同じ名前", familyMemberId: 12 }} members={members} people={["同じ名前"]} onSelect={onSelect} />);
  const select = screen.getByRole("combobox", { name: "受取人" }) as HTMLSelectElement;
  expect(select.value).toBe("member:12");
  expect(screen.getByRole("option", { name: "同じ名前（子・ID 11）" })).toBeTruthy();
  fireEvent.change(select, { target: { value: "member:11" } });
  expect(onSelect).toHaveBeenLastCalledWith({ recipient: "同じ名前", familyMemberId: 11 });
  rerender(<BenefitRecipientSelect aria-label="受取人" selection={{ recipient: "古い名前", familyMemberId: 12 }} members={[members[0], { ...members[1], name: "新しい名前" }]} people={[]} onSelect={onSelect} />);
  expect(select.value).toBe("member:12");
  expect(select.selectedOptions[0].textContent).toBe("新しい名前");
  fireEvent.change(select, { target: { value: "" } });
  expect(onSelect).toHaveBeenLastCalledWith({ recipient: "", familyMemberId: undefined });
});
