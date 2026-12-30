-- 索引の整理。行の値・制約は変えない。

-- ほかの索引（複合・一意）の先頭の列と同じで、そちらで引けるもの
DROP INDEX "InheritanceCase_fiscalYear_idx";
DROP INDEX "CompanyBranch_companyId_idx";
DROP INDEX "Referrer_companyId_idx";
DROP INDEX "CaseHeir_caseId_idx";
DROP INDEX "CaseRelatedParty_caseId_idx";
DROP INDEX "CaseProgress_caseId_idx";
DROP INDEX "CaseExpense_caseId_idx";
DROP INDEX "CaseSpecialAddition_caseId_idx";
DROP INDEX "CaseAdministrativeFee_caseId_idx";

-- 検索にも並べ替えにも使っていないもの（カナの検索は部分一致なので btree では引けない）
DROP INDEX "InheritanceCase_createdAt_idx";
DROP INDEX "InheritanceCase_deceasedNameKana_idx";
DROP INDEX "InheritanceCase_deceasedNameKanaNormalized_idx";
DROP INDEX "HeirPerson_nameKana_idx";
DROP INDEX "HeirPerson_nameKanaNormalized_idx";
DROP INDEX "HeirPerson_active_idx";
DROP INDEX "RelatedPartyPerson_nameKana_idx";
DROP INDEX "RelatedPartyPerson_nameKanaNormalized_idx";
DROP INDEX "RelatedPartyPerson_profession_idx";
DROP INDEX "RelatedPartyPerson_active_idx";
DROP INDEX "AuditLog_changedAt_idx";
DROP INDEX "Department_active_idx";
DROP INDEX "Assignee_active_idx";
DROP INDEX "Company_active_idx";
DROP INDEX "CompanyBranch_active_idx";
DROP INDEX "Referrer_active_idx";

-- 料金表の項目を消すとき、参照している明細を探すための外部キーの索引
CREATE INDEX "CaseAdministrativeFee_feeItemId_idx" ON "CaseAdministrativeFee"("feeItemId");
