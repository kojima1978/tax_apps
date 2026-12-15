-- 二次相続の試算（配偶者の固有財産と最後の試算結果）を年度ごとに保存する。
ALTER TABLE "Snapshot" ADD COLUMN "secondaryInheritanceSimulation" JSONB;
