# 出資持分の評価額試算ツール

医療法人の出資持分の評価額の概算を知りたい方向けのツールです。

画面上部の「使い方」で、必要な資料、入力手順、結果の確認・出力、保存済みデータの再開方法を確認できます。[使い方を開く](http://localhost/medical/help/)

## 主な機能

### 評価額計算（4ステップ入力）

| STEP | 内容 |
|:-----|:-----|
| STEP0 | 基本情報（医療法人名・担当者・事業年度の選択）※登録済み最新年度を自動選択 |
| STEP1 | 医療法人規模の判定（正職員数・総資産・売上高） |
| STEP2 | 財務データ入力（決算書より純資産・利益を入力）※入力不要セルは「―」表示 |
| STEP3 | 出資者情報（出資者名簿より出資者・出資金額を入力） |

### 計算結果

- **出資持分評価額**: 当初出資額 → 現在評価額 → みなし贈与税額の3段階表示
- **各出資者の内訳**: 出資者別の評価額・贈与税額テーブル
- **参考要素一覧**: 医療法人規模・類似業種比準価額・純資産価額・L値・評価方式
- **計算過程モーダル**: 類似業種比準方式・純資産価額方式・1口あたり評価額の詳細計算過程

### 出力機能

| 機能 | 説明 |
|:-----|:-----|
| Excel出力 | 基本情報・評価額・出資者内訳・参考要素をExcelファイルとしてダウンロード |
| JSON出力 | 評価データをJSON形式でエクスポート（バックアップ・移行用） |
| JSONインポート | エクスポートしたJSONを読み込んで入力画面に復元 |
| 印刷 | A4縦3ページ（計算結果・詳細情報・計算過程）の印刷レイアウト |
| DB保存 | SQLiteデータベースへの保存・上書き |

### マスタデータ管理

- **医療法人マスタ**: 医療法人情報の登録・編集・無効化・削除
- **担当者マスタ**: 担当者情報の登録・編集・無効化・削除
- **類似業種データ**: 年度別の類似業種比準方式の基準値管理
  - 選択年度の有効なデータのみ使用。未登録・取得失敗・不正値の場合は試算、印刷、Excel出力を行わない。
  - 平均株価・1口あたり利益・1口あたり純資産は正の数値が必要。登録値が評価時点に適しているかは別途確認する。

### 保存データ管理

- 過去の評価計算の一覧表示・検索・読込・削除
- 個別レコードのJSONエクスポート
- JSONインポートによるデータ復元
- DBバックアップ・リストア（全データJSON一括）

## セットアップ

### アクセス先

| 経路 | URL |
|:-----|:----|
| ポータルの「医療法人株式評価」または Nginx Gateway | [http://localhost/medical/](http://localhost/medical/) |
| この PC からの直接アクセス | [http://localhost:3010/medical/](http://localhost:3010/medical/) |

Docker はアプリのポート `3010` をホストの `127.0.0.1:3010` に公開します。起動前チェックで、このポートと他のアプリのポートに競合がないことを確認してください。

### Docker での起動

リポジトリのルートから Git Bash で実行します。

```bash
./docker/scripts/manage.sh preflight
```

起動するモードに合わせて、次のどちらかを実行します。

| モード | コマンド |
|:-------|:---------|
| 開発（ソースの変更を自動反映） | `./docker/scripts/manage.sh start medical-stock-valuation` |
| 本番（Next.js の standalone ビルド） | `./docker/scripts/manage.sh start --prod medical-stock-valuation` |

起動後は `./docker/scripts/manage.sh status` で `medical-stock-valuation` が `healthy` になったことを確認できます。[ヘルスチェック](http://localhost:3010/medical/api/health/) はアプリと SQLite が正常な場合に `{"status":"ok","database":"ok"}` を返します。

## データベース

### スキーマ

| テーブル | 説明 |
|:--------|:-----|
| companies | 医療法人マスタ（論理削除対応） |
| users | 担当者マスタ（論理削除対応） |
| valuations | 評価レコード |
| financial_data | 財務データ |
| investors | 出資者情報 |
| similar_industry_data | 類似業種データマスタ（論理削除対応） |

詳細は [ER_DIAGRAM.md](ER_DIAGRAM.md) を参照してください。

### データベースファイル

- **コンテナ内のパス**は `/app/data/doctor.db` です。
- **データボリューム**は `medical-stock-valuation-data` です。開発と本番で同じボリュームを使います。`manage.sh` は既存のボリュームを再利用し、新規環境ではボリュームを作成します。

### バックアップと復元

SQLite の `doctor.db` はシステムの一括バックアップに含まれます。アプリ単位の手順は [バックアップと復元](../../docker/RESTORE.md) を参照してください。保存データ画面から評価データを JSON で書き出すこともできます。

## 技術スタック

| カテゴリ | 技術 |
|:--------|:-----|
| フレームワーク | Next.js 16.4.6 (App Router) |
| UI | React 19, Tailwind CSS 3.4 |
| 言語 | TypeScript 5 |
| データベース | SQLite (better-sqlite3 12.5) |
| Excel出力 | ExcelJS 4.4 + file-saver 2.0 |
| 数値入力 | react-number-format 5.4 |
| アイコン | Lucide React |
| 画像最適化 | sharp 0.33 |
| Docker | ホスト側 `127.0.0.1:3010`、ベースパス `/medical` |

## プロジェクト構造

```
medical-stock-valuation/
├── app/                                    # Next.js App Router
│   ├── page.tsx                            # ホーム画面（評価データ入力）
│   ├── results/page.tsx                    # 計算結果（Excel/JSON/印刷）
│   ├── saved-data/page.tsx                 # 保存データ一覧
│   ├── gift-tax-table/page.tsx             # 贈与税速算表
│   ├── company-settings/page.tsx           # 医療法人マスタ設定
│   ├── user-settings/page.tsx              # 担当者マスタ設定
│   ├── similar-industry-settings/page.tsx  # 類似業種データ設定
│   ├── not-found.tsx                       # 404ページ
│   ├── layout.tsx                          # ルートレイアウト
│   ├── globals.css                         # グローバルスタイル（印刷CSS含む）
│   └── api/                                # APIルート
│       ├── health/route.ts                 # アプリと SQLite のヘルスチェック
│       ├── companies/route.ts              # 医療法人CRUD API
│       ├── users/route.ts                  # 担当者CRUD API
│       ├── valuations/route.ts             # 評価レコードAPI
│       ├── similar-industry/route.ts       # 類似業種データAPI
│       └── backup/route.ts                 # DBバックアップ/リストアAPI
├── components/
│   ├── Header.tsx                          # ヘッダー（ナビゲーション）
│   ├── Modal.tsx                           # モーダルダイアログ
│   ├── Button.tsx                          # ボタンコンポーネント
│   ├── Toast.tsx                           # トースト通知
│   ├── ConfirmDialog.tsx                   # 確認ダイアログ
│   ├── PrintHeader.tsx                     # 印刷用ヘッダー
│   ├── ResultsExcelExport.tsx              # Excel出力（データ駆動セクションビルダー）
│   ├── SimpleMasterSettingsPage.tsx         # マスタ設定共通ページ
│   ├── CalculationDetailsModal.tsx         # 計算過程モーダル（dispatcher）
│   ├── calculation-details/               # 計算過程詳細
│   │   ├── SimilarIndustryDetails.tsx      # 類似業種比準方式
│   │   ├── NetAssetDetails.tsx             # 純資産価額方式
│   │   ├── PerShareDetails.tsx             # 1口あたり評価額
│   │   └── helpers.tsx                     # DetailRow/DetailTable/ResultBox
│   └── valuation/                          # 評価入力ステップ
│       ├── Step0BasicInfo.tsx              # 基本情報入力（年度自動選択）
│       ├── Step1CompanySize.tsx            # 医療法人規模判定
│       ├── Step2FinancialData.tsx          # 財務データ入力（DisabledCell）
│       └── Step3Investors.tsx              # 出資者情報入力
├── hooks/
│   ├── useFormData.ts                      # フォームデータ管理（14 state + handlers）
│   ├── useSavedData.ts                     # 保存データ管理（CRUD + JSON export/import）
│   ├── useMasterSettings.ts               # マスタ設定共通hook（fetchList利用）
│   ├── useSaveValuation.ts                 # DB保存機能
│   └── useExcelExport.ts                   # Excel出力hook（isExporting + handleExport）
├── lib/
│   ├── calculations.ts                     # 評価額計算ロジック
│   ├── types.ts                            # アプリケーション型定義
│   ├── db.ts                               # データベース初期化・テーブル定義
│   ├── db-types.ts                         # データベース型定義
│   ├── excel-styles.ts                     # Excelスタイル定数・setupExcelWorkbook
│   ├── json-export-import.ts               # JSON出力/読込ユーティリティ
│   ├── button-styles.ts                    # ボタンスタイル定数（BTN/INLINE_BTN）
│   ├── constants.ts                        # 定数定義
│   ├── utils.ts                            # 汎用ユーティリティ（formatSen/formatYen/fetchList）
│   ├── date-utils.ts                       # 日付変換（toWareki/generateYearRange）
│   ├── form-utils.ts                       # フォームユーティリティ
│   ├── record-actions.ts                   # レコード操作共通処理
│   ├── api-utils.ts                        # API共通処理（createMasterRouteHandlers）
│   └── company.ts                          # 会社情報定数
├── data/
│   └── doctor.db                           # SQLiteデータベース（自動作成）
├── docs/
│   └── er-diagram.md                       # データベースER図（詳細）
├── public/
│   ├── hospital.svg / hospital2.svg        # 病院アイコン
│   ├── doctor.svg / clinic.svg / seminar.svg / calculator.svg
├── scripts/
│   └── add-is-active-to-similar-industry.ts # マイグレーション（is_activeカラム追加）
├── Dockerfile                              # マルチステージビルド（deps/dev/builder/runner）
├── docker-compose.yml                      # スタンドアロンDocker設定（PORT=3010環境変数）
├── docker-compose.prod.yml                 # 本番オーバーライド（runner target + データvolume）
├── .dockerignore                           # ビルド除外
├── ER_DIAGRAM.md                           # データベースER図（概要）
├── next.config.ts                          # Next.js設定（standalone出力・basePath=/medical）
├── tailwind.config.ts                      # Tailwind設定
└── package.json
```

## 注意事項

※ 正確な評価額を算出するには、税理士等の専門家へご相談ください。
