import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { codedColumns } from "@/lib/coded-columns";
import { acquisitionReasonOptions, disabilityOptions, relationshipOptions } from "@/lib/family";

const migrationsDir = join(process.cwd(), "prisma/migrations");
/** 適用順に読み、同じ名前の CHECK は後のものを正とする。 */
const checks = new Map<string, string[]>();
for (const name of readdirSync(migrationsDir).sort()) {
  let sql = "";
  try { sql = readFileSync(join(migrationsDir, name, "migration.sql"), "utf8"); } catch { continue; }
  for (const match of sql.matchAll(/ADD CONSTRAINT "(\w+)_check" CHECK \("\w+" IN \(([^)]*)\)\)/g)) {
    checks.set(match[1], [...match[2].matchAll(/'([^']*)'/g)].map((value) => value[1]));
  }
}

describe("区分の列の値", () => {
  it.each(Object.entries(codedColumns))("%s は DB の CHECK と同じ", (column, values) => {
    expect(checks.get(column.replace(".", "_"))).toEqual([...values]);
  });

  it("画面の選択肢は DB が受け付ける値と同じ", () => {
    expect(relationshipOptions.map(({ value }) => value)).toEqual([...codedColumns["FamilyMember.relationship"]]);
    expect(acquisitionReasonOptions.map(({ value }) => value)).toEqual([...codedColumns["FamilyMember.acquisitionReason"]]);
    expect(disabilityOptions.map(({ value }) => value)).toEqual([...codedColumns["FamilyMember.disabilityCategory"]]);
  });
});
