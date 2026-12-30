-- 削除した案件の中身の控え。元に戻すときに使う（既存の行は変えない）
CREATE TABLE "DeletedCase" (
    "id" SERIAL NOT NULL,
    "auditLogId" INTEGER NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "DeletedCase_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DeletedCase_auditLogId_key" ON "DeletedCase"("auditLogId");

ALTER TABLE "DeletedCase" ADD CONSTRAINT "DeletedCase_auditLogId_fkey"
  FOREIGN KEY ("auditLogId") REFERENCES "AuditLog"("id") ON DELETE CASCADE ON UPDATE CASCADE;
