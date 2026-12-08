# private-banking（ファミリー B/S）

顧客（世帯）ごとに家族・財産・負債をまとめ、ファミリー B/S と相続税の試算を出すアプリ。
画面・データ・計算の仕様は **`docs/SPEC.md`** が本体で、ここは動かし方だけを書く。

構成は Next.js 16（App Router）+ React 19 + TypeScript / Prisma 6 / PostgreSQL 16。
検証は Zod、グラフは recharts。

資産・負債詳細では現金・預貯金と有価証券の名称欄を入力・表示・印刷から除外し、現金・預貯金の預金種類は自由入力する。
中分類は「金融資産・保険資産」「不動産」「事業関連資産」「その他資産」で表示する。
負債の部には葬儀関連費用を含む。詳細表の編集は変更アイコンのみから開き、操作アイコンは↑・↓・編集・ゴミ箱の順とする。
保険は保険会社、不動産は用途の見出しを使い、名称相当の列の右の縦線を表示しない。退職金は勤務先を必須・先頭、制度名・契約名を任意・後に配置する。

死亡保険金・死亡退職金の受取人は、指定時に親族の既存IDと取り分を保存する。
氏名は親族情報から取得するため、親族の名前変更は画面・印刷・全年度に反映される。
旧形式の氏名だけの設定は一意に一致した場合のみIDへ移行し、一致しない場合は受取人を再指定する。

## 画面

すべて `/private-banking` の下（詳しくは `docs/SPEC.md` §3）。

| パス | 中身 |
|---|---|
| `/` | 顧客一覧（`?staffId=` で担当者を絞った状態で開ける。社員台帳の担当件数のリンク先） |
| `/quality` | データ品質（入力漏れ・不整合の一覧） |
| `/properties` | 不動産一覧（全顧客横断） |
| `/settings` | 共通設定（全顧客で共有する追加通貨の登録） |
| `/staff` | 担当者の一覧（社員台帳の写し・表示だけ。退職日の翌日から使用停止、退職予定の人は退職日まで候補に残る（判定は `shared/staff-retirement`）。切替手順は `STAFF-CUTOVER.md`） |
| `/backup` / `/restore` | 全体の JSON バックアップ / 復元 |
| `/help` | 使い方（業務の流れと各画面の操作。本文は `src/lib/help-content.ts`。画面を足したら本文も直す ── テストがサイドバーの画面名と突き合わせる） |
| `/customers/{id}/…` | 顧客ごとの画面（プロフィール・家族・税・B/S・資産・負債一覧／詳細・不動産の今後の方針（`property-plan`）・年度比較・操作記録・顧客単位のバックアップ） |
| `GET /api/staff-directory/workload` | 社員台帳が読む、台帳ID ごとの担当顧客数（読むだけ・氏名は返さない。終わりが無いので進行中＝すべて） |

## 名前

| | |
|---|---|
| URL | `/private-banking/`（`next.config.ts` の `basePath`） |
| コンテナ | `private-banking-app`（サービス名 `private-banking-web`）/ `private-banking-postgres` |
| ポート | 3025（画面）/ 3026（DB。どちらも `127.0.0.1` だけで待ち受ける） |
| ボリューム | `private-banking_private_banking_postgres`（DB）/ `private-banking_private_banking_next`（dev の `.next`） |

外からはゲートウェイ（nginx）経由で `/private-banking/` に入る。上流は `private-banking-app:3025`。

## コマンド

```bash
# 起動（dev）
docker/scripts/manage.sh start private-banking

# 本番モードへ切り替えて起動（パスワードの生成と ALTER ROLE はここで走る）
docker/scripts/manage.sh start --prod private-banking

# 再ビルド（いま動いているモードを踏襲する）
docker/scripts/manage.sh build private-banking

# 編集しながら開発する間、別ターミナルで開いておく（フォアグラウンド）
docker/scripts/manage.sh watch private-banking

# テスト（型検査 + vitest。稼働中のコンテナの中で回る）
docker/scripts/manage.sh test private-banking
```

- **起動は `manage.sh` から行う**。素の `docker compose up` は base の compose だけを読むので
  本番で動いているアプリを dev サーバに作り替え、個別に `-f docker-compose.prod.yml` を並べて叩くと
  本番パスワードの生成（`ensure_production_env`）が飛んで、entrypoint が開発用の既定パスワードを
  弾いて restart ループになる

## dev はソースを bind mount しない

**dev でもソースはイメージ同梱 + `docker compose watch` で同期する**（`manage.sh watch`）。
Docker Desktop for Windows の bind mount は起動直後の `scandir` が EFAULT を返すことがあり、
Next の dev サーバはスキャンに失敗したディレクトリ配下のルートを警告1行だけ残して丸ごと落とす
（「`✓ Ready` なのに 404」のまま動き続ける）。bind mount を無くしてこの経路ごと消した。

- `watch` の同期先（`docker-compose.yml` の `develop.watch`）:
  - `sync`: `./src` / `./public`
  - `rebuild`: `./prisma` / `package.json` / `package-lock.json` / `next.config.ts`
- **watch を止めている間の変更は入らない**。そのときは `manage.sh build private-banking`
- 同期はオーバーレイの上位層へ直接書くのでコンテナ内の inotify が鳴らない。**ポーリングが2箇所要る**:
  ルート表用の `WATCHPACK_POLLING`（compose の environment）と Turbopack の再コンパイル用の
  `watchOptions.pollIntervalMs`（`next.config.ts`）
- **スキャンガード**: 上の障害は health をすり抜けるので、`docker-entrypoint.sh` が dev サーバの出力を
  FIFO 経由で見張り、`Watchpack Error (initial scan)` が出たら落とす → `restart: unless-stopped` で
  上がり直す。next は `exec` せず子プロセスとして起動し、`docker stop` の TERM は trap で転送する
- dev の起動時に `/app/.next/dev` を消す（前回のビルド結果とのハッシュ食い違いで HMR が壊れるため）

## 本番

- `docker-compose.prod.yml` は `target: runner`・`read_only: true`（書けるのは tmpfs の `/tmp` だけ）・
  `volumes: !reset []`（base の `.next` ボリュームが本番ビルドを覆い隠さないよう、`!reset` が必須）
- **本番ではどの変更も `build` しないと入らない**
- entrypoint は `POSTGRES_PASSWORD` が空・`change-me`・`pb_dev_password` のままなら起動を拒む
- 本番イメージの Prisma CLI は `/app/prisma-cli` に別に入れてある（Dockerfile の `prisma-cli` ステージ）

## DB とマイグレーション

- 起動のたびに entrypoint が `prisma migrate deploy` を流す。スキーマの変更はマイグレーションを足して
  `prisma/migrations/` へ入れる
- DB は空のボリュームを `POSTGRES_INITDB_ARGS` で照合順序 `C` に初期化する。既存のボリュームを移すのは
  `manage.sh collation private-banking --yes`（手順書は `docker/COLLATION-MIGRATION.md`。この開発 PC は移行済み）
- Prisma クライアントは `npm ci` の `postinstall` でイメージに入る。**実行時に `prisma generate` しないこと**
  （書き込み層に残って `build` でも `apply` でも戻らない）
- health は `/private-banking/api/health`（DB まで見る）

## 相続税の計算

相続税額は**相続税シミュレーター（`inheritance-tax-app`）の API を呼んで**出す
（`src/app/api/inheritance-tax-calculate` / `inheritance-tax-secondary`）。

| 環境変数 | 既定 |
|---|---|
| `INHERITANCE_TAX_API_URL` | `http://inheritance-tax-app:3004/inheritance-tax-app/api/calculate` |
| `INHERITANCE_TAX_API_KEY` | 空 |

相続税シミュレーターが止まっていると試算は出ない（`tax-apps-network` 上のサービス名で叩く）。

## バックアップと復元

全アプリ共通の仕組み（取るのは全体で1つ、戻すのはアプリごと）は [docker/RESTORE.md](../../docker/RESTORE.md)。

- **全体バックアップに入るもの**: DB の `pg_dump`（`private-banking-postgres`）と `.env`
  （`backup.sh` の `PG_TARGETS` / `SETTINGS_TARGETS`）
- **取る**: `docker/scripts/manage.sh backup`（全体。ふだんはウォッチドッグが自動で回すので叩かなくてよい）
- **戻す**: `docker/scripts/manage.sh restore private-banking <バックアップ>`。`--yes` が無ければ一覧だけ出して
  何も変えない。実行は `--yes` を付けて、人の確認の後。`.env` は無いときだけ置く
- 画面の `/backup` / `/restore` は別の経路で、全体または1世帯を JSON で書き出し・読み込みする
  （新規出力は `schemaVersion` 2、旧1も取り込み可）。担当者は台帳ID → コードで識別し、担当変更履歴も保存する。
  担当者は社員台帳の写しなので、取込・復元で担当者を作ったり書き換えたりはしない（今の一覧に無ければエラー）。
  共通設定で足した通貨も入る（読み込みは足すだけ。全体復元でも既存の通貨は消さない）。

## テスト

`npm test` は `npm run typecheck && vitest run`。`manage.sh test` は**稼働中のコンテナの中で**回し
（`TEST_TARGETS` の `private-banking:private-banking-app:npm test`）、同じものが CI の matrix にもある。

- `<アプリ名>-test` の使い捨てサービスは無いので、**本番モードで動いている間は手元では飛ばされる**
  （CI では回る）。手で回すなら `manage.sh start private-banking` で dev へ戻す
- `package.json` を変えたら `manage.sh build private-banking`（watch の `rebuild` でも作り直される）
- `npm run test:integration` は **実際の DB へつなぐ**（`clientCode` が `INTEGRATION-TEST` の世帯を作って消す）。
  既定の `test` では飛ばされる。顧客データの入った DB に対して叩くときはその前提で
- `npm run test:staff-integration` は担当者コード・履歴・JSON全体復元の検証用。全体復元を含むため、
  `DATABASE_URL` のDB名が `pb_staff_verification` の検証専用DBでのみ実行する。既定の `test` では飛ばされる。

### 旧住所の移行（2026-12）

通常の更新時の `prisma migrate deploy` で `20261207000000_structured_property_locations` を実行し、旧原文を県・市区町村・大字・小字・丁目・番地へ移します。移行できた明細から `assetDetails.propertyAddress` キーを削除し、非空の既存入力値・金額・方針を保全します。解析不能な原文は残します。旧JSONの復元でも住所を正規化します。各稼働環境は更新前にバックアップを取り、更新後に不動産の住所を確認してください。DB全体やテーブルの削除は不要です。

### 生前贈与・贈与税の登録

「資産・負債詳細」の「偶発債務」の隣にある「生前贈与・贈与税」から登録・編集します。「入力・編集」から表形式で入力します。贈与時期は「1年前（2025年）」のように表示年度を基準に年単位で選びます。人・年・方式ごとの贈与額合計、加算対象額、控除対象贈与税額を1行にまとめます。財産名・月日・メモは入力しません。暦年課税の新規候補は当年〜7年前、精算課税はそれ以前の西暦も指定できます。金額は確認済みの加算対象額・控除対象額を手入力し、保存後は表示年度の相続税を再計算します。

更新には **private-banking と inheritance-tax-app の両方**を反映してください。`20261208000000_gift_adjustments` は年度にnullableのJSONカラムを追加するだけで、既存明細・金額を変更しません。先にバックアップを取ってから通常の `manage.sh build` で更新します。
