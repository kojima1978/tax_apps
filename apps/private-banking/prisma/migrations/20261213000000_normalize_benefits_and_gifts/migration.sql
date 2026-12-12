BEGIN;

CREATE UNIQUE INDEX "FamilyMember_id_householdId_key" ON "FamilyMember" ("id", "householdId");
CREATE UNIQUE INDEX "Snapshot_id_householdId_key" ON "Snapshot" ("id", "householdId");
CREATE UNIQUE INDEX "Position_id_snapshotId_key" ON "Position" ("id", "snapshotId");

CREATE TABLE "BenefitRecipient" (
  "positionId" integer NOT NULL,
  "snapshotId" integer NOT NULL,
  "householdId" integer NOT NULL,
  "sortOrder" integer NOT NULL,
  "familyMemberId" integer,
  "legacyName" text,
  "numerator" integer NOT NULL,
  "denominator" integer NOT NULL,
  PRIMARY KEY ("positionId", "sortOrder"),
  CHECK ("familyMemberId" IS NULL OR "legacyName" IS NULL),
  CHECK ("denominator" > 0 AND "numerator" >= 0 AND "numerator" <= "denominator")
);
CREATE INDEX "BenefitRecipient_snapshotId_householdId_idx" ON "BenefitRecipient" ("snapshotId", "householdId");
ALTER TABLE "BenefitRecipient" ADD CONSTRAINT "BenefitRecipient_positionId_snapshotId_fkey"
  FOREIGN KEY ("positionId", "snapshotId") REFERENCES "Position" ("id", "snapshotId")
  ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE "GiftAssetRecord" (
  "snapshotId" integer NOT NULL,
  "householdId" integer NOT NULL,
  id uuid NOT NULL,
  "sortOrder" integer NOT NULL,
  "familyMemberId" integer NOT NULL,
  "name" text NOT NULL,
  "giftDate" date NOT NULL,
  "giftValueJpy" decimal(24,0) NOT NULL,
  "additionJpy" decimal(24,0) NOT NULL,
  regime text NOT NULL CHECK (regime IN ('CALENDAR', 'SETTLEMENT')),
  note text NOT NULL,
  PRIMARY KEY ("snapshotId", id),
  CHECK ("additionJpy" BETWEEN 0 AND "giftValueJpy")
);
CREATE TABLE "GiftTaxRecord" (
  "snapshotId" integer NOT NULL,
  "householdId" integer NOT NULL,
  id uuid NOT NULL,
  "sortOrder" integer NOT NULL,
  "familyMemberId" integer NOT NULL,
  "year" integer NOT NULL,
  "taxCreditJpy" decimal(24,0) NOT NULL,
  regime text NOT NULL CHECK (regime IN ('CALENDAR', 'SETTLEMENT')),
  note text NOT NULL,
  PRIMARY KEY ("snapshotId", id),
  CHECK ("taxCreditJpy" >= 0)
);
CREATE UNIQUE INDEX "GiftTaxRecord_snapshotId_familyMemberId_year_regime_key"
  ON "GiftTaxRecord" ("snapshotId", "familyMemberId", "year", regime);

CREATE INDEX "BenefitRecipient_familyMemberId_householdId_idx" ON "BenefitRecipient" ("familyMemberId", "householdId");
ALTER TABLE "BenefitRecipient"
  ADD CONSTRAINT "BenefitRecipient_snapshotId_householdId_fkey"
    FOREIGN KEY ("snapshotId", "householdId") REFERENCES "Snapshot" (id, "householdId")
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT "BenefitRecipient_familyMemberId_householdId_fkey"
    FOREIGN KEY ("familyMemberId", "householdId") REFERENCES "FamilyMember" (id, "householdId")
    DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX "GiftAssetRecord_familyMemberId_householdId_idx" ON "GiftAssetRecord" ("familyMemberId", "householdId");
ALTER TABLE "GiftAssetRecord"
  ADD CONSTRAINT "GiftAssetRecord_snapshotId_householdId_fkey"
    FOREIGN KEY ("snapshotId", "householdId") REFERENCES "Snapshot" (id, "householdId")
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT "GiftAssetRecord_familyMemberId_householdId_fkey"
    FOREIGN KEY ("familyMemberId", "householdId") REFERENCES "FamilyMember" (id, "householdId")
    DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX "GiftTaxRecord_familyMemberId_householdId_idx" ON "GiftTaxRecord" ("familyMemberId", "householdId");
ALTER TABLE "GiftTaxRecord"
  ADD CONSTRAINT "GiftTaxRecord_snapshotId_householdId_fkey"
    FOREIGN KEY ("snapshotId", "householdId") REFERENCES "Snapshot" (id, "householdId")
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT "GiftTaxRecord_familyMemberId_householdId_fkey"
    FOREIGN KEY ("familyMemberId", "householdId") REFERENCES "FamilyMember" (id, "householdId")
    DEFERRABLE INITIALLY DEFERRED;

-- 既存API・バックアップの書式を受け取り、参照情報の保存先を明細テーブルに限定する。
CREATE FUNCTION store_benefit_recipients() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  recipients jsonb := NEW."assetDetails"->'benefitAllocations';
  legacy_name text;
  owner_id integer;
BEGIN
  DELETE FROM "BenefitRecipient" WHERE "positionId" = NEW.id;
  IF NEW.category IN ('INSURANCE', 'RETIREMENT_ALLOWANCE') THEN
    IF recipients IS NULL OR recipients = 'null' OR recipients = '[]' THEN
      legacy_name := NEW."assetDetails"->>CASE WHEN NEW.category = 'INSURANCE' THEN 'beneficiary' ELSE 'retirementRecipient' END;
      recipients := CASE WHEN COALESCE(legacy_name, '') = '' THEN '[]'::jsonb
        ELSE jsonb_build_array(jsonb_build_object('recipient', legacy_name, 'numerator', 1, 'denominator', 1)) END;
    END IF;
    SELECT "householdId" INTO STRICT owner_id FROM "Snapshot" WHERE id = NEW."snapshotId";
    INSERT INTO "BenefitRecipient" ("positionId", "snapshotId", "householdId", "sortOrder", "familyMemberId", "legacyName", numerator, denominator)
    SELECT NEW.id, NEW."snapshotId", owner_id, ordinal - 1, (row->>'familyMemberId')::integer,
      CASE WHEN row->>'familyMemberId' IS NULL THEN row->>'recipient' END,
      (row->>'numerator')::integer, (row->>'denominator')::integer
    FROM jsonb_array_elements(recipients) WITH ORDINALITY AS entries(row, ordinal);
  END IF;
  NEW."assetDetails" := NEW."assetDetails" - ARRAY['benefitAllocations', 'beneficiary', 'retirementRecipient'];
  RETURN NEW;
END $$;

CREATE TRIGGER store_benefit_recipients
  BEFORE INSERT OR UPDATE OF "assetDetails", category ON "Position"
  FOR EACH ROW EXECUTE FUNCTION store_benefit_recipients();

CREATE FUNCTION store_gift_records() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "GiftAssetRecord" WHERE "snapshotId" = NEW.id;
  DELETE FROM "GiftTaxRecord" WHERE "snapshotId" = NEW.id;
  INSERT INTO "GiftAssetRecord" ("snapshotId", "householdId", id, "sortOrder", "familyMemberId", name, "giftDate", regime, "giftValueJpy", "additionJpy", note)
  SELECT NEW.id, NEW."householdId", (row->>'id')::uuid, ordinal - 1,
    (row->>'familyMemberId')::integer, row->>'name', (row->>'giftDate')::date,
    row->>'regime', (row->>'giftValueJpy')::decimal, (row->>'additionJpy')::decimal, COALESCE(row->>'note', '')
  FROM jsonb_array_elements(NEW."giftAdjustments"->'assets') WITH ORDINALITY AS entries(row, ordinal);

  INSERT INTO "GiftTaxRecord" ("snapshotId", "householdId", id, "sortOrder", "familyMemberId", "year", regime, "taxCreditJpy", note)
  SELECT NEW.id, NEW."householdId", (row->>'id')::uuid, ordinal - 1, (row->>'familyMemberId')::integer,
    (row->>'year')::integer, row->>'regime', (row->>'taxCreditJpy')::decimal, COALESCE(row->>'note', '')
  FROM jsonb_array_elements(NEW."giftAdjustments"->'taxes') WITH ORDINALITY AS entries(row, ordinal);
  NEW."giftAdjustments" := NULL;
  RETURN NEW;
END $$;

CREATE TRIGGER store_gift_records
  BEFORE INSERT OR UPDATE OF "giftAdjustments" ON "Snapshot"
  FOR EACH ROW EXECUTE FUNCTION store_gift_records();

UPDATE "Snapshot" SET "giftAdjustments" = "giftAdjustments" WHERE "giftAdjustments" IS NOT NULL;
UPDATE "Position" SET "assetDetails" = "assetDetails"
WHERE category IN ('INSURANCE', 'RETIREMENT_ALLOWANCE')
  AND "assetDetails" ?| ARRAY['benefitAllocations', 'beneficiary', 'retirementRecipient'];

-- 旧氏名をIDに移せるのは、同じ顧客内で一意に一致する場合だけ。
WITH matches AS (
  SELECT r."positionId", r."sortOrder", min(m.id) AS member_id
  FROM "BenefitRecipient" r
  JOIN "FamilyMember" m ON m."householdId" = r."householdId"
    AND regexp_replace(normalize(m.name, NFKC), '[[:space:]]', '', 'g') =
        regexp_replace(normalize(r."legacyName", NFKC), '[[:space:]]', '', 'g')
  WHERE r."familyMemberId" IS NULL AND r."legacyName" <> ''
  GROUP BY r."positionId", r."sortOrder"
  HAVING count(*) = 1
)
UPDATE "BenefitRecipient" r SET "familyMemberId" = m.member_id, "legacyName" = NULL
FROM matches m WHERE (r."positionId", r."sortOrder") = (m."positionId", m."sortOrder");

SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE "Snapshot" ADD CONSTRAINT "Snapshot_giftAdjustments_write_only" CHECK ("giftAdjustments" IS NULL);
ALTER TABLE "Position" ADD CONSTRAINT "Position_benefits_in_recipient_table"
  CHECK (NOT ("assetDetails" ?| ARRAY['benefitAllocations', 'beneficiary', 'retirementRecipient']));

COMMIT;

