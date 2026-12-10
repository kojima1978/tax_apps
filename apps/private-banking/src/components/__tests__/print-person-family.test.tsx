// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PersonFamilyPrintView } from "@/components/print-person-family";
import type { FamilyMember } from "@/lib/family";
import type { Portfolio } from "@/lib/portfolio-view";

afterEach(cleanup);

it("基準日に応じた控除額は万円だけを表示し、不明・対象外を金額と区別する", () => {
  const member = { id: 1, name: "架空未成年", nameKana: "", relationship: "CHILD", acquisitionReason: "INHERITANCE", civilShareNumerator: 1, civilShareDenominator: 1, taxShareNumerator: 1, taxShareDenominator: 1, specialTaxAddition: false, disabilityCategory: "SPECIAL", birthDate: "2010-12-11", note: "", sortOrder: 0 } as FamilyMember;
  const props = { household: { name: "架空本人", birthDate: "1950-01-01" } as Portfolio["household"], members: [member], referenceDate: "2026-12-10" };
  const { rerender } = render(<PersonFamilyPrintView {...props} />);
  const row = () => screen.getByText("架空未成年").closest("tr")!;
  expect(within(row()).getByText("30万円")).toBeTruthy();
  expect(within(row()).getByText("1,400万円")).toBeTruthy();
  rerender(<PersonFamilyPrintView {...props} referenceDate="2026-12-11" />);
  expect(within(row()).getByText("20万円")).toBeTruthy();
  expect(within(row()).getByText("1,380万円")).toBeTruthy();
  rerender(<PersonFamilyPrintView {...props} members={[{ ...member, birthDate: null }]} />);
  expect(row().querySelectorAll("td")[8].textContent).toBe("－");
  expect(row().querySelectorAll("td")[9].textContent).toBe("－");
});
