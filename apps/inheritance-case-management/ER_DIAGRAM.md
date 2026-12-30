# 相続税申告案件管理 ER図

最終更新: 2026-12-27  
正本: [`web/prisma/schema.prisma`](web/prisma/schema.prisma)

## エンティティ関連図

```mermaid
erDiagram
    Department ||--o{ Assignee : "所属"
    Assignee o|--o{ InheritanceCase : "担当"
    Assignee o|--o{ InheritanceCase : "社内紹介"

    Company ||--o{ CompanyBranch : "支店"
    Company ||--o{ Referrer : "所属"
    CompanyBranch o|--o{ Referrer : "支店所属"
    Referrer o|--o{ InheritanceCase : "社外紹介"

    InheritanceCase ||--o{ CaseHeir : "相続人を紐付け"
    HeirPerson ||--o{ CaseHeir : "案件を紐付け"
    InheritanceCase ||--o{ CaseRelatedParty : "関係者を紐付け"
    RelatedPartyPerson ||--o{ CaseRelatedParty : "案件を紐付け"

    InheritanceCase ||--o{ CaseProgress : "工程"
    InheritanceCase ||--o{ CaseExpense : "立替金"
    InheritanceCase ||--o{ CaseSpecialAddition : "特別業務報酬"
    InheritanceCase ||--o{ CaseAdministrativeFee : "遺産整理業務"
    AdministrativeFeeItem o|--o{ CaseAdministrativeFee : "料金表から写す"
    InheritanceCase ||--o| CaseSchedule : "お客様用の工程表"
    AuditLog ||--o| DeletedCase : "削除した案件の控え"

    InheritanceCase {
        Int id PK
        String deceasedName
        String deceasedNameKana
        String deceasedNameKanaNormalized
        DateTime dateOfDeath
        String status
        Boolean isUndivided
        BigInt taxAmount
        Int feeAmount
        Int fiscalYear
        Int estimateAmount
        BigInt propertyValue
        Float referralFeeRate
        Int referralFeeAmount
        Int estimateReferralFeeAmount
        Boolean isReferralFeeManual
        Boolean isEstimateReferralFeeManual
        Int landRosenkaCount
        Int landBairitsuCount
        Int unlistedStockCount
        Int feeCalculationHeirCount
        Int discountAmount
        Boolean administrativeDiscountEnabled
        Int administrativeDiscountAmount
        Json feeCalcSnapshot
        String summary
        String memo
        DateTime caseAddedDate
        DateTime caseCompletedDate
        DateTime billedDate
        DateTime paidDate
        Int assigneeId FK
        Int internalReferrerId FK
        Int referrerId FK
        String createdBy
        String updatedBy
        DateTime createdAt
        DateTime updatedAt
    }

    Department {
        Int id PK
        String name UK
        Int sortOrder
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }

    Assignee {
        Int id PK
        String name
        String nameKana
        String employeeId
        Int departmentId FK
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }

    Company {
        Int id PK
        String name UK
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }

    CompanyBranch {
        Int id PK
        Int companyId FK
        String name
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }

    Referrer {
        Int id PK
        Int companyId FK
        Int branchId FK
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }

    HeirPerson {
        Int id PK
        String name
        String nameKana
        String nameKanaNormalized
        DateTime dateOfBirth
        String phone
        String postalCode
        String address
        String addressFromPostalCode
        String addressManual
        String memo
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }

    RelatedPartyPerson {
        Int id PK
        String name
        String nameKana
        String nameKanaNormalized
        String profession
        String phone
        String postalCode
        String address
        String addressFromPostalCode
        String addressManual
        String memo
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }

    CaseHeir {
        Int id PK
        Int caseId FK
        Int personId FK
        String relationship
        Int relationshipSortOrder
        Int sortOrder
        String memo
    }

    CaseRelatedParty {
        Int id PK
        Int caseId FK
        Int personId FK
        Int sortOrder
        String memo
    }

    CaseProgress {
        Int id PK
        Int caseId FK
        String stepId
        String name
        Int sortOrder
        DateTime date
        String memo
        Boolean isDynamic
    }

    CaseExpense {
        Int id PK
        Int caseId FK
        Int sortOrder
        DateTime date
        String description
        Int amount
        String memo
        String payerCompany
    }

    CaseSpecialAddition {
        Int id PK
        Int caseId FK
        Int sortOrder
        String description
        Int amount
    }

    AdministrativeFeeItem {
        Int id PK
        String category
        Int categoryOrder
        String name
        Int unitPrice
        String note
        Int sortOrder
        Boolean active
    }

    CaseAdministrativeFee {
        Int id PK
        Int caseId FK
        Int feeItemId FK
        Int sortOrder
        String category
        String name
        Int quantity
        Int unitPrice
        String memo
    }

    CaseSchedule {
        Int id PK
        Int caseId FK
        String addressee
        String startMonth
        String currentStepId
        Json steps
        DateTime createdAt
        DateTime updatedAt
    }

    ScheduleStandard {
        Int id PK
        Json works
        DateTime createdAt
        DateTime updatedAt
    }

    AuditLog {
        Int id PK
        String entity
        Int entityId
        String action
        Json changes
        String changedBy
        DateTime changedAt
    }

    DeletedCase {
        Int id PK
        Int auditLogId FK
        Json data
    }

    StaffDirectorySyncRun {
        Int id PK
        DateTime at
        String trigger
        Boolean ok
        String error
        Int created
        Int updated
        Json unlinked
    }
```

## 関係と制約

| 親 | 子・参照元 | 関係 | 削除時 |
| --- | --- | --- | --- |
| `Department` | `Assignee.departmentId` | 部門1件に担当者0件以上 | `SetNull` |
| `Assignee` | `InheritanceCase.assigneeId` | 担当者1名が案件0件以上を担当 | `SetNull` |
| `Assignee` | `InheritanceCase.internalReferrerId` | 担当者1名が案件0件以上を社内紹介 | `SetNull` |
| `Company` | `CompanyBranch.companyId` | 会社1件に支店0件以上 | `Restrict` |
| `Company` | `Referrer.companyId` | 会社1件に社外紹介者0件以上 | `Restrict` |
| `CompanyBranch` | `Referrer.branchId` | 紹介者の支店は任意 | `SetNull` |
| `Referrer` | `InheritanceCase.referrerId` | 案件の社外紹介者は任意 | `SetNull` |
| `InheritanceCase` | 工程・立替金・特別業務報酬・遺産整理業務・人物中間テーブル | 案件1件に明細0件以上 | `Cascade` |
| `InheritanceCase` | `CaseSchedule.caseId` | 案件1件に工程表は0か1件 | `Cascade` |
| `AuditLog` | `DeletedCase.auditLogId` | 削除の履歴1件に控えは0か1件 | `Cascade` |
| `AdministrativeFeeItem` | `CaseAdministrativeFee.feeItemId` | 料金表の行は任意（自由入力の行は NULL） | `SetNull` |
| `HeirPerson` | `CaseHeir.personId` | 相続人と案件は多対多 | `Restrict` |
| `RelatedPartyPerson` | `CaseRelatedParty.personId` | 関係者と案件は多対多 | `Restrict` |

## DB制約（Prisma スキーマには出ないもの）

マイグレーションの SQL で張っているため `schema.prisma` には現れない。

| 対象 | 制約 | 中身 |
| --- | --- | --- |
| `InheritanceCase.status` | `InheritanceCase_status_check` | `見積前` / `見積中` / `見送り` / `受託` / `手続中` / `最終確認` / `申告済` / `請求済` / `入金済` のいずれか |
| `caseAddedDate` | `InheritanceCase_caseAddedDate_status_check` | `受託`〜`入金済`のときだけ値があり、それ以外は NULL |
| `caseCompletedDate` | `InheritanceCase_caseCompletedDate_status_check` | `申告済`〜`入金済`のときだけ値がある |
| `billedDate` | `InheritanceCase_billedDate_status_check` | `請求済` / `入金済`のときだけ値がある |
| `paidDate` | `InheritanceCase_paidDate_status_check` | `入金済`のときだけ値がある |
| `referralFeeAmount` | `InheritanceCase_referralFee_auto_amount_check` | `isReferralFeeManual = false` なら `FLOOR(feeAmount × referralFeeRate / 100)` と一致 |
| `estimateReferralFeeAmount` | `InheritanceCase_estimateReferralFee_auto_amount_check` | `isEstimateReferralFeeManual = false` なら `FLOOR(estimateAmount × referralFeeRate / 100)` と一致 |
| `Referrer` | `Referrer_company_branch_key`（一意索引） | `companyId + COALESCE(branchId, 0)` で一意。支店なしの紹介者も会社ごとに1件だけ |

ステータスの日付は「ちょうどそのステータスまでの日付だけがある」形になる。ステータスを戻すと
先の日付は消え、進めると要る日付が埋まっていなければ保存できない。

## 補足

- `AuditLog.changedBy`は変更した人の氏名です。社員台帳から消えても読めるよう、IDではなく氏名で残します。操作者が未選択の変更と、記録を始める前（2026年12月まで）の変更は空です。
- `AuditLog.entityId`は複数種類のエンティティを記録するため、DB外部キーを設定していません。
- `DeletedCase.data`は削除した案件の本体と、一緒に消えた明細の控えです（行の形はJSONバックアップと同じ）。元に戻すか、完全に消すと消えます。完全に消したときは、その案件の`AuditLog`も消し、氏名も金額も入らない`PURGE`の1行（`entity`は`DeletedCase`）だけを残します。控えを残す前（2026年12月まで）の削除には行がありません。
- `StaffDirectorySyncRun`は社員台帳からの写しの記録で、ほかの表とは結び付けません。1回につき1行、直近20回と最後に成功した回だけを残し、バックアップの対象にもしません。
- `CompanyBranch`は`companyId + name`、人物中間テーブルは`caseId + personId`で一意です。`AdministrativeFeeItem`は`category + name`で一意です。
- `Referrer`は氏名を持たず、「会社＋支店（任意）」そのものが紹介元です。
- `feeCalculationHeirCount`は報酬計算の入力値であり、`CaseHeir`の紐付け人数とは別の業務値です。
- 紹介料額は非NULLで保持し、自動計算か手動上書きかを`isReferralFeeManual`と`isEstimateReferralFeeManual`で区別します。
- 相続人と関係者は役割固有項目と管理画面が異なるため、`HeirPerson`と`RelatedPartyPerson`に意図的に分離しています。
- `CaseAdministrativeFee`は料金表の値を写して持ちます（`category` / `name` / `unitPrice`）。料金表を後から直しても登録済み案件の金額は動かず、`feeItemId`は出どころの控えです。遺産整理業務の合計は税理士報酬（`feeAmount`）とは別建てで、売上集計には混ぜません。
- `CaseSchedule.steps`は各回の内容・作業・時期の配列です（形は`web/src/lib/schedule-plan.ts`の`ScheduleStep`）。案件本体の列にしないのは、工程表の保存で案件の`updatedAt`（同時編集の検知に使う）を動かさないためです。
- `ScheduleStandard`は会社の標準工程で、全体で1行だけ持ちます（`works`の形は同じファイルの`ScheduleWork`）。工程表は内容の名前と作業を写して持つので、外部キーは無く、標準工程を変えても保存済みの工程表は動きません。
- 年計表は`paidDate`（入金日）を計上月として集計します。
- 案件一覧は`fiscalYear`＋（`status` / `assigneeId` / `internalReferrerId`）＋`dateOfDeath`の複合索引で引きます（`InheritanceCase_list_*_idx`）。
- 索引は「絞り込み・結合・外部キーの確認で実際に引く列」だけに張ります。複合索引や一意索引の先頭の列には単独の索引を重ねません。部分一致で探す列（カナなど）と`active`には張りません。
- Mermaidの属性欄では任意項目も型名のみで表記しています。NULL可否・既定値・索引の正確な定義はPrismaスキーマを参照してください。
