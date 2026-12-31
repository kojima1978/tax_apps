-- 取得者・負担者に別の顧客の家族を結び付けられないようにし、区分の列に決まった値以外が入らないようにする。
-- 既存の行の値は変えない（取得者・負担者へ、明細から分かる年度IDと顧客IDを写すだけ）。
-- 決まりに合わない行が1件でもあれば、全体を取り消して止まる。
BEGIN;

-- 1. 取得者・負担者（死亡保険金の受取人 BenefitRecipient と同じ持ち方）
ALTER TABLE "PositionAllocation"
  DROP CONSTRAINT "PositionAllocation_positionId_fkey",
  DROP CONSTRAINT "PositionAllocation_familyMemberId_fkey",
  ADD COLUMN "snapshotId" integer,
  ADD COLUMN "householdId" integer;

UPDATE "PositionAllocation" allocation
SET "snapshotId" = snapshot.id, "householdId" = snapshot."householdId"
FROM "Position" position
JOIN "Snapshot" snapshot ON snapshot.id = position."snapshotId"
WHERE position.id = allocation."positionId";

ALTER TABLE "PositionAllocation"
  ALTER COLUMN "snapshotId" SET NOT NULL,
  ALTER COLUMN "householdId" SET NOT NULL;

DROP INDEX "PositionAllocation_familyMemberId_idx";
CREATE INDEX "PositionAllocation_familyMemberId_householdId_idx" ON "PositionAllocation" ("familyMemberId", "householdId");
CREATE INDEX "PositionAllocation_snapshotId_householdId_idx" ON "PositionAllocation" ("snapshotId", "householdId");

-- 明細・年度を消せば一緒に消える。家族は、割り振りが残っているうちは消せない
-- （顧客ごと消すときは割り振りも同時に消えるので、確認はトランザクションの終わりに行う）。
ALTER TABLE "PositionAllocation"
  ADD CONSTRAINT "PositionAllocation_positionId_snapshotId_fkey"
    FOREIGN KEY ("positionId", "snapshotId") REFERENCES "Position" (id, "snapshotId")
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT "PositionAllocation_snapshotId_householdId_fkey"
    FOREIGN KEY ("snapshotId", "householdId") REFERENCES "Snapshot" (id, "householdId")
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT "PositionAllocation_familyMemberId_householdId_fkey"
    FOREIGN KEY ("familyMemberId", "householdId") REFERENCES "FamilyMember" (id, "householdId")
    DEFERRABLE INITIALLY DEFERRED;

-- 2. 区分の列。値の一覧は src/lib/coded-columns.ts と同じ（テストで突き合わせる）。
--    値を増やすときは、新しい migration で CHECK を作り直す。
ALTER TABLE "PositionAllocation"
  ADD CONSTRAINT "PositionAllocation_role_check" CHECK ("role" IN ('ACQUIRER', 'DEBT_BEARER'));
ALTER TABLE "Position"
  ADD CONSTRAINT "Position_side_check" CHECK ("side" IN ('ASSET', 'LIABILITY')),
  ADD CONSTRAINT "Position_liquidity_check" CHECK ("liquidity" IN ('HIGH', 'MEDIUM', 'LOW')),
  ADD CONSTRAINT "Position_valuationFormula_check" CHECK ("valuationFormula" IN ('MANUAL', 'STOCK', 'UNIT_RATE', 'LAND_ROADSIDE', 'LAND_MULTIPLIER', 'BUILDING'));
ALTER TABLE "FamilyMember"
  ADD CONSTRAINT "FamilyMember_relationship_check" CHECK ("relationship" IN ('SELF', 'SPOUSE', 'CHILD', 'GRANDCHILD', 'PARENT', 'GRANDPARENT', 'SIBLING', 'NIECE_NEPHEW', 'OTHER')),
  ADD CONSTRAINT "FamilyMember_acquisitionReason_check" CHECK ("acquisitionReason" IN ('INHERITANCE', 'BEQUEST', 'GIFT', 'OTHER')),
  ADD CONSTRAINT "FamilyMember_disabilityCategory_check" CHECK ("disabilityCategory" IN ('NONE', 'GENERAL', 'SPECIAL'));
ALTER TABLE "Household"
  ADD CONSTRAINT "Household_heirRank_check" CHECK ("heirRank" IN ('none', 'rank1', 'rank2', 'rank3'));

COMMIT;
