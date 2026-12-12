BEGIN;

DO $$
DECLARE
  person_table text;
  has_conflict boolean;
BEGIN
  FOREACH person_table IN ARRAY ARRAY['HeirPerson', 'RelatedPartyPerson'] LOOP
    -- Backfill legacy addresses when the missing part can be recovered without guessing.
    EXECUTE format($sql$
      UPDATE %I
      SET "addressManual" = substr("address", char_length("addressFromPostalCode") + 1)
      WHERE "addressManual" = ''
        AND starts_with("address", "addressFromPostalCode")
        AND "address" <> "addressFromPostalCode"
    $sql$, person_table);

    EXECUTE format($sql$
      SELECT EXISTS (
        SELECT 1 FROM %I
        WHERE "address" <> ''
          AND "address" <> "addressFromPostalCode" || "addressManual"
      )
    $sql$, person_table) INTO has_conflict;
    IF has_conflict THEN
      RAISE EXCEPTION 'Conflicting legacy address values in %', person_table;
    END IF;

    EXECUTE format($sql$
      ALTER TABLE %I
        DROP COLUMN "address",
        ADD COLUMN "address" text GENERATED ALWAYS AS ("addressFromPostalCode" || "addressManual") STORED NOT NULL
    $sql$, person_table);
  END LOOP;
END $$;

ALTER TABLE "CaseHeir" DROP COLUMN "relationshipSortOrder";

COMMIT;
