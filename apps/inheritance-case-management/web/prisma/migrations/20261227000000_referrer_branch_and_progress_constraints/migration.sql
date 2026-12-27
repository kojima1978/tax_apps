-- 紹介者の部門が、その紹介者の会社の部門であることと、同じ案件に同じ工程が2行入らないことを DB で守る。
-- 先に違反している行を直す（記録は消さない）。同じ直し方を JSON の復元でも行う（src/lib/services/backup-integrity.ts）。

-- 1. 別の会社の部門を指している紹介者は、紹介者の会社の同じ名前の部門へ付け替える（無ければ作る）
INSERT INTO "CompanyBranch" ("companyId", "name", "active", "createdAt", "updatedAt")
SELECT DISTINCT r."companyId", b."name", true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Referrer" r
JOIN "CompanyBranch" b ON b."id" = r."branchId"
WHERE b."companyId" <> r."companyId"
ON CONFLICT ("companyId", "name") DO NOTHING;

-- 付け替えた結果、同じ会社・同じ部門の紹介者が重なるときは1人にまとめ、案件はその紹介者へ移す
CREATE TEMP TABLE "_referrer_fix" ON COMMIT DROP AS
SELECT r."id", nb."id" AS "newBranchId",
       FIRST_VALUE(r."id") OVER (PARTITION BY nb."id" ORDER BY r."active" DESC, r."id") AS "keepId"
FROM "Referrer" r
JOIN "CompanyBranch" b ON b."id" = r."branchId"
JOIN "CompanyBranch" nb ON nb."companyId" = r."companyId" AND nb."name" = b."name";

UPDATE "InheritanceCase" c SET "referrerId" = f."keepId"
FROM "_referrer_fix" f WHERE c."referrerId" = f."id" AND f."id" <> f."keepId";

DELETE FROM "Referrer" r USING "_referrer_fix" f WHERE r."id" = f."id" AND f."id" <> f."keepId";

UPDATE "Referrer" r SET "branchId" = f."newBranchId"
FROM "_referrer_fix" f WHERE r."id" = f."id" AND r."branchId" <> f."newBranchId";

-- 2. 同じ案件で重なった工程は、2行目以降の工程 ID だけを振り直す（名前・完了日・備考はそのまま）
UPDATE "CaseProgress" p SET "stepId" = 'dup-' || p."id"
FROM (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "caseId", "stepId" ORDER BY "sortOrder", "id") AS rn
  FROM "CaseProgress"
) d
WHERE p."id" = d."id" AND d.rn > 1;

-- 3. 制約
CREATE UNIQUE INDEX "CompanyBranch_id_companyId_key" ON "CompanyBranch"("id", "companyId");

ALTER TABLE "Referrer" DROP CONSTRAINT "Referrer_branchId_fkey";
ALTER TABLE "Referrer" ADD CONSTRAINT "Referrer_branchId_companyId_fkey"
  FOREIGN KEY ("branchId", "companyId") REFERENCES "CompanyBranch"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "CaseProgress_caseId_stepId_key" ON "CaseProgress"("caseId", "stepId");
