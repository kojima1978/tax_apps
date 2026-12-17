-- 立替金を立て替えた自社グループの法人名（社員台帳の会社名の写し）。既存の明細は未指定（NULL）のまま。
ALTER TABLE "CaseExpense" ADD COLUMN "payerCompany" VARCHAR(100);
