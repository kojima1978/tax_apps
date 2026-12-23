# 保険証券分析・診断ダッシュボード

保険コンサルタント向けに、顧客ごとの保険証券を管理し、保障内容・保険料負担・証券別分析を可視化するNext.jsアプリです。証券情報はSQLiteに保存し、CSV取込、JSON貼り付け、印刷用レポート出力に対応しています。

## 主な機能

- 顧客ケース、家族情報、代理店情報、保険証券の管理
- 代理店情報のSQLite保存、代理店マスターへの登録・更新・呼び出し
- 保険証券CSV取込と重複証券番号チェック
- 保険証券画像OCR向けJSONプロンプトの表示・編集・SQLite保存
- 現在の月額保険料負担、死亡保障、入院日額のサマリー表示
- 保険料推移、保障推移、種類別概要、個別証券分析
- A4横向きの印刷レポート、表紙、ページ番号、証券別改ページ
- SQLiteデータベースのバックアップ（画面から落とす）とお客様単位の JSON 書き出し・復元
- アプリ内の「使い方」画面（`/insurance/help/`。お客様一覧の「使い方」とサイドバーから別タブで開く、A4 縦で印刷可）

## 技術スタック

| 分類 | 技術 |
|---|---|
| フレームワーク | Next.js 16 App Router |
| UI | React 19, TypeScript 6, lucide-react |
| グラフ | Recharts |
| データベース | SQLite, better-sqlite3 |
| 実行環境 | Docker, node:22-alpine |

## 起動

起動・再ビルドはリポジトリのルートから `manage.sh` で行います。[ルートREADMEの共通ルール](../../README.md#ai-が守ること)も参照してください。

```bash
docker/scripts/manage.sh start insurance-app          # dev
docker/scripts/manage.sh start --prod insurance-app   # 本番（standalone）
docker/scripts/manage.sh build insurance-app          # 再ビルド（いま動いているモードを踏襲）
docker/scripts/manage.sh logs insurance-app
```

画面はゲートウェイ経由の `/insurance/`（直接なら `http://localhost:3030/insurance/`）。
`3020` は相続税案件管理が使うので、このアプリの標準ポートは `3030` です。

- dev はソースの主要ディレクトリを読み取り専用で bind mount します
- 本番（`docker-compose.prod.yml`、`target: runner`）はソースを同梱するので、**どの変更も `build` しないと入りません**
- dev も本番も `node` ユーザーで動きます。メモリ上限は dev 1536M / 本番 192M（Node のヒープ上限はそれぞれ 1024 / 128MB）

ヘルスチェック:

```bash
curl http://localhost:3030/insurance/api/health/
```

DB（`/app/data/insurance.sqlite`）を開いて読めることに加え、DB ファイルと `/app/data` に書けるかまで見ます。
basePath が `/insurance` で末尾スラッシュ必須です（無いと 308）。使えなければ `503 {"status":"degraded","database":"EACCES"}` のようにエラーコードを返し、コンテナは unhealthy になります。

## 検証コマンド

テスト（型検査 + vitest）:

```bash
docker/scripts/manage.sh test insurance-app
```

`npm test` = `npm run typecheck && vitest run`。本番モードで稼働中でも回ります ── 本番イメージには
vitest も tsc も無いので、dev ステージの使い捨てサービス `insurance-app-test`（`profiles: ["test"]`）で走らせます。
テストは一時ディレクトリの SQLite を使うので、ボリュームの本物の DB には触りません。CI（`.github/workflows/ci.yml`）でも同じものが走ります。

| テスト | 対象 |
|:--|:--|
| `utils/dateUtils.test.ts` | 日本時間の「今日」・満年齢・和暦 |
| `utils/policyTotals.test.ts` | 保障終了の判定（被保険者の年齢）と合計、グラフ用の年齢の読み替え、診断 |
| `utils/policyValidation.test.ts` | 保存前の確認（どの証券の何が足りないか） |
| `utils/caseLocation.test.ts` | 開いているお客様と画面の URL |
| `utils/chartAxis.test.ts` | グラフの年齢の軸 |
| `utils/beneficiaryUtils.test.ts` | 受取人を足したときの割合 |
| `services/appState.test.ts` | 新規お客様の氏名、サンプルデータの入れ直し（家族4人・契約9件、参照先の実在、二重に増えない、ほかのケースに触らない）とケースの削除 |
| `services/beneficiaryAllocations.test.ts` | 受取割合を `policy_beneficiaries` で持つことと、旧版の JSON 列からの移行 |
| `services/policyAmounts.test.ts` | 金額の列を契約通貨へ畳む移行、円換算は読み出しで作る、解約返戻金も契約通貨で持つ |
| `lib/jsonBackup.test.ts` | JSON 一括バックアップの書き出しと読み戻し |
| `lib/help-content.test.ts` | 使い方の本文（見出しの番号・表の列数、お客様の画面の表がサイドバーと一致） |
| `lib/shared/help-doc/helpDoc.test.ts` | 使い方の共通部品（原本は `shared/help-doc`、`shared/sync.sh` で配る） |

## データ保存

SQLite は名前付きボリューム `insurance-app-data`（compose 上は `insurance_data`）の `/app/data/insurance.sqlite` にあります。
dev も本番も同じボリュームなので、モードを切り替えてもデータは同じです。

- スキーマにマイグレーションは無く、`lib/db.ts` が起動時に `CREATE TABLE IF NOT EXISTS` と `ALTER TABLE ADD COLUMN` を流します（`docs/er-diagram.md`）

ポートを変更する場合は、`Dockerfile` の `APP_PORT` と `HEALTHCHECK`、`docker-compose.yml` の `APP_PORT` / `ports` / `healthcheck`、`package.json` の起動スクリプト、ゲートウェイの `nginx/includes/upstreams.conf` / `maps.conf`、README/docs の URL を同じ値に揃えます。

## バックアップと復元

共通のバックアップ手順と復元前の確認は [docker/RESTORE.md](../../docker/RESTORE.md) を参照してください。

- **全体バックアップに入るもの**: 上の SQLite のボリューム（`backup.sh` の `SQLITE_TARGETS`）
- **戻す**: `docker/scripts/manage.sh restore insurance-app <バックアップ>`。
- **画面からの別の経路**: お客様の画面の「データ管理」→「バックアップ」で SQLite ファイルをそのまま落とす（画面から戻す口は無い。戻すのは上の `restore`）。お客様単位なら JSON 出力と、お客様一覧の「JSON から復元」

## 関連ドキュメント

- [技術仕様書](docs/specification.md)
- [ER図](docs/er-diagram.md)
