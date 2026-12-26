-- お客様用の工程表で選べる内容と、会社の標準工程。全体で1行だけ持ち、行が無いあいだは
-- アプリの初期の内容（src/lib/schedule-plan.ts の INITIAL_SCHEDULE_WORKS）を使う。
CREATE TABLE "ScheduleStandard" (
    "id" SERIAL NOT NULL,
    "works" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScheduleStandard_pkey" PRIMARY KEY ("id")
);
