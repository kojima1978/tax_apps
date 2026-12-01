-- 口座の名義の区分（被相続人／相続人）。
--
-- 相続人の通帳も預かって、被相続人の口座から相続人の口座への資金移動を測るため。
-- 名義人の氏名は既存の holder に入れる（相続人は複数ありうるので、氏名で人を分ける）。
-- 今ある口座はすべて被相続人の口座として扱う（列の既定値）── 画面の見え方は変わらない。
-- 相続人の口座は氏名が無いと誰の口座か分からないので、氏名を必須にする。

ALTER TABLE "analyzer_account"
  ADD COLUMN "holder_role" VARCHAR(20) NOT NULL DEFAULT 'decedent';

ALTER TABLE "analyzer_account"
  ADD CONSTRAINT "analyzer_account_holder_role_check"
  CHECK ("holder_role" IN ('decedent', 'heir'));

ALTER TABLE "analyzer_account"
  ADD CONSTRAINT "analyzer_account_heir_holder_check"
  CHECK ("holder_role" <> 'heir' OR btrim(coalesce("holder", '')) <> '');
