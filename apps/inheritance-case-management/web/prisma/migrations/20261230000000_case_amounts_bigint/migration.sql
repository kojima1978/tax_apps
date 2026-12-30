-- 遺産総額と申告納税額は INTEGER の上限（約21億円）を超えうるので BIGINT に広げる。値は変わらない。
-- AlterTable
ALTER TABLE "InheritanceCase" ALTER COLUMN "taxAmount" SET DATA TYPE BIGINT,
ALTER COLUMN "propertyValue" SET DATA TYPE BIGINT;
