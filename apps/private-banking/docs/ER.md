# Private BankingのER図と正規化レビュー

Prismaスキーマ、SQLマイグレーション、更新APIに基づく設計レビュー。稼働DBはDocker Engineへの接続権限がなく、適用済みマイグレーションおよび実データの整合性は未確認。

## ER図

主要列を掲載。複合一意制約は図の下に記載。

```mermaid
erDiagram
    Staff o|..o{ Household : "現在の担当"
    Staff o|..o{ StaffAssignment : "担当者参照"
    Household ||..o{ StaffAssignment : "担当履歴"
    Household ||..o{ FamilyMember : "親族"
    Household ||..o{ Snapshot : "年度"
    Household o|..o{ ActivityLog : "操作履歴"
    Snapshot ||..o{ Position : "資産・負債明細"
    Position ||..o{ PositionAllocation : "配分"
    FamilyMember ||..o{ PositionAllocation : "取得・負担"

    Household {
        int id PK
        string clientCode UK
        int staffId FK
        boolean hasSpouse
        string heirRank
        int heirCount
    }
    Snapshot {
        int id PK
        int householdId FK
        int fiscalYear
        date asOfDate
        boolean isCurrent
        decimal estimatedInheritanceTax
        json inheritanceTaxCalculation
        json secondaryInheritanceSimulation
        decimal otherTaxes
        decimal successionCosts
        json fxRates
    }
    Position {
        int id PK
        int snapshotId FK
        uuid lineageKey
        string side
        string category
        string currency
        decimal originalAmount
        decimal fxRate
        decimal valueJpy
        json assetDetails
    }
    PositionAllocation {
        int id PK
        int positionId FK
        int familyMemberId FK
        string role
        int numerator
        int denominator
    }
    FamilyMember {
        int id PK
        int householdId FK
        string name
        string relationship
        string acquisitionReason
    }
    Staff {
        int id PK
        string staffCode UK
        int staffDirectoryId UK
        string name
    }
    StaffAssignment {
        int id PK
        int householdId FK
        int staffId FK
        string staffCode
        string staffName
        datetime startedAt
        datetime endedAt
    }
    ActivityLog {
        int id PK
        int householdId FK
        string householdName
        string clientCode
        string entityType
        string entityId
    }
    AppCurrency {
        string code PK
        string name
    }
    StaffDirectorySyncRun {
        int id PK
        datetime at
        boolean ok
        json unlinked
    }
```

| テーブル | 制約・補足 |
|---|---|
| Snapshot | 顧客ID＋年度で一意。現在年度は顧客ごとに最大1件（部分一意索引）。 |
| Position | 年度ID＋系譜キーで一意。系譜キーにより年度をまたいだ同一明細を追跡できる。 |
| PositionAllocation | 明細ID＋親族ID＋役割で一意。分子・分母の正値はSQLのCHECKで保証。 |
| StaffAssignment | 終了日時が空の履歴は顧客ごとに最大1件（部分一意索引）。 |
| AppCurrency | 追加通貨の台帳。既定通貨はアプリ定義で、通貨列との外部キーはない。 |
| StaffDirectorySyncRun | 社員台帳の同期ログ。Staff.staffDirectoryIdは外部台帳のIDで、このDB内の外部キーはない。 |

## 正規化の評価

顧客、年度、資産・負債明細、親族は更新単位ごとに分離されている。親族と明細の多対多関係は中間テーブルで表す。相続税額・その他税金・承継関連費用は年度に集約済み。主要部分は正規化されているが、派生値や履歴を含むため、スキーマ全体を一律に第3正規形とは判定しない。

| 優先度 | 確認事項 | 現状と判断 |
|---|---|---|
| 高 | 別顧客の親族への配分 | 二つの外部キーは実在する明細と親族を保証する。両者の顧客ID一致は外部キーだけでは保証されない。通常の登録・更新APIは顧客IDで親族を絞り込む。直接SQLや別の取込経路も使うならDB側の保証を検討する。 |
| 中 | 現在担当者と担当履歴 | Household.staffIdと終了日時が空の担当履歴が現在担当者を表す。共通更新処理が顧客行をロックし、同一トランザクションで両方を更新する。部分一意索引は履歴件数を制限するが、両者の担当者一致までは保証しない。 |
| 中 | 円換算額・持分 | 円換算額は元通貨額とレートから計算して保存。持分も分数と小数を併せて持つ。どちらも入力を変更する経路で同期が必要。換算額を保持する場合は丸め規則と再計算経路をそろえる。 |
| 維持 | 親族明細と簡易入力 | 親族明細がある場合はそこから家族構成を導出し、空の場合に限って顧客の簡易入力値を使用する。簡易入力には独自の役割がある。 |
| 維持 | 操作・担当変更時の名前やコード | 当時の表示を残す意図的な保存。担当者や顧客のマスタ変更および削除後も履歴の文脈が残る。 |
| 要件次第 | JSON列と資産の系譜 | 計算内訳は年度の記録として扱える。通貨別レートや資産詳細を横断検索する要件が増えた時点で、検索・制約の対象となる属性を子テーブルに分ける。 |

## 確認した実装

- [Prismaスキーマ](../prisma/schema.prisma)
- [現在年度と年度別の税金・費用](../prisma/migrations/20261027000000_snapshot_owns_taxes/migration.sql)
- [担当履歴の部分一意索引](../prisma/migrations/20261019000000_staff_codes_and_assignment_history/migration.sql)
- [担当者の共通更新処理](../src/lib/staff-assignment.ts)
- [親族明細からの家族構成導出](../src/lib/portfolio.ts)
- [明細の登録API](../src/app/api/positions/route.ts)
