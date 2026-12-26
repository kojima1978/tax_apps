-- お客様に渡す工程表を案件ごとに残す（案件1件に0か1件）。
-- 案件本体の列にしないのは、工程表の保存で案件の updatedAt（同時編集の検知に使う）を動かさないため。
CREATE TABLE "CaseSchedule" (
    "id" SERIAL NOT NULL,
    "caseId" INTEGER NOT NULL,
    "addressee" VARCHAR(100) NOT NULL,
    "startMonth" VARCHAR(7) NOT NULL,
    "currentStepId" VARCHAR(100) NOT NULL,
    "steps" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CaseSchedule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CaseSchedule_caseId_key" ON "CaseSchedule"("caseId");

ALTER TABLE "CaseSchedule" ADD CONSTRAINT "CaseSchedule_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "InheritanceCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;
