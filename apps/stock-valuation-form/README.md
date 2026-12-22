# 取引相場のない株式の評価明細書

国税庁の「取引相場のない株式（出資）の評価明細書」（第１表の１〜第７表の３）をブラウザ上で入力・自動計算・印刷するWebフォームアプリケーションです。
同梱の API（Hono + Prisma + PostgreSQL）が、類似業種比準価額に使う業種目マスタ・業種目別株価等の配信と、評価案件（会社1社・課税時期1つぶんの入力）の保存を受け持ちます。

## 機能

### 画面の流れ

会社一覧（`#cases`）→ その会社の年度一覧（`#cases/<会社>`）→ 帳票（`#form`）。どの画面を出すかは
`src/features/cases/screen.ts` の `resolveRoute` だけが決めます。帳票の「← 一覧」はその会社の年度一覧へ戻ります。

**使い方**（`#help`）は会社一覧・年度一覧のヘッダーと帳票のツールバーの「使い方」から開き、開く前の画面へ戻ります。
本文は `src/features/help/helpContent.ts`（表の一覧とショートカットは定義から作る）、印刷は A4 縦。

- **案件は DB に保存**（`ValuationCase`）。帳票への入力は自動で保存され、案件に紐づいていない入力も
  3秒後に自動で案件になります（ゴミ箱へ移した直後の入力は作り直しません）
- **楽観ロック**: 画面は読んだときの `updatedAt` を `expectedUpdatedAt` で送り、別の端末（や MCP サーバー）が
  先に更新していれば 409。自動保存を止めてヘッダに「読み直す」を出します
- 同じ会社の年分は `companyKey` でまとめます（会社マスタは作らない。キーは翌年度更新・複製のときに初めて振る。
  振られていない案件は会社名で名寄せ）
- 新しい案件を作る口は1つ（既存の会社は選ばせて前年分を写す）。複製・ゴミ箱（`archivedAt`。実体は残る）・復元あり
- 会社一覧の「削除」から対象年分を選び、まとめてゴミ箱へ移動。更新日時の競合があれば全件中止します。
- 通常一覧とゴミ箱は件数付きの切替で分離。ゴミ箱は会社名・課税時期・削除日時を案件ごとに表示し、復元・確認付きの完全削除ができます。
- localStorage（キー `stock-valuation-form-data`）は帳票の作業中の写しで、保存先の本体は DB です

### 様式（サイドバーの11タブ ＋ サマリー）

| タブ | 様式 | 内容 |
|---|---|---|
| 第１表の１ | 評価上の株主の判定及び会社規模の判定の明細書 | 株主判定・議決権割合・業種目番号 |
| 第１表の２ | 同（続） | 会社規模（従業員数・総資産・取引金額）の判定 |
| 第２表 | 特定の評価会社の判定の明細書 | 比準要素数・株式等/土地等保有割合による判定 |
| 第３表 | 一般の評価会社の株式及び株式に関する権利の価額の計算明細書 | 原則的評価方式・配当還元方式 |
| 第４表の１ | 類似業種比準価額等の計算明細書 | 1株当たりの配当金額・利益金額・純資産価額 |
| 第４表の２ | 同（続） | 類似業種比準価額の計算 |
| 第５表 | 1株当たりの純資産価額（相続税評価額）の計算明細書 | 資産・負債明細（続紙対応・決算書の表の貼り付け取込） |
| 第６表 | 特定の評価会社の株式及び株式に関する権利の価額の計算明細書 | 比準要素数1／株式等・土地等保有／開業後3年未満等 |
| 第７表の１ | 株式等保有特定会社の株式の価額の計算明細書 | 受取配当金収受割合・S1の比準要素 |
| 第７表の２ | 同（続） | S1の類似業種比準価額 |
| 第７表の３ | 同（続） | S1の純資産価額・S2・株式の価額 |

タブ列の先頭は様式ではない「サマリー」（入力内容から顧客説明用のA4レポートを作る）。
第４表の１／第４表の２は同じデータバケット（`table4`）、第７表の１／第７表の２も同じバケット（`table7`）を共有します。表示だけを様式単位に分けています。

### 共通機能

- サイドバーによる様式の切り替え（第２表の判定で「記載が必要な表」にバッジ表示）
- A4実寸（210mm × 297mm）で様式原本の罫線位置に合わせたグリッドレイアウト
- JSON での保存・読込（`Ctrl+S` で保存）。他の PC への持ち出しはこちら
- 翌年度更新（直前期の数値を直前々期へ順送りした**翌事業年度の案件を新しく作って移る**。前年分は案件として残る）
- 印刷（「印刷」で様式を選んでまとめて印刷、または現在の表だけを印刷。`Ctrl+P` は現在の表をすぐ印刷。`.no-print` で操作UIを除外）
- 業種目データ管理画面（`#industry-data`。年分の追加・月別株価の登録／訂正・貼り付け取込・JSON入出力・参考資料）
- 入力前提のチェック、必須項目ナビ（記載対象の表すべての未入力件数）、整合性チェック、キーボードショートカット一覧（`?`。`Ctrl+←/→` で表の移動）
- 行のドラッグ＆ドロップ並び替え（HTML5 ネイティブ D&D）
- 欄の辞書（`GET /stock-valuation-form/api/field-catalog`）。外部の AI ツールから数字を入れる
  `apps/mcp-server` は、どの欄が何かをこれだけから知る（様式を直したら辞書も一緒に直る形）。
  鍵は「様式の略号:様式に印字されている識別記号」（`4-1:G01`）── 記号は様式ごとに振り直されて
  いるので略号まで含める。載せているのは**資料から転記できる欄だけ**（第1表の1 の会社情報と株主、
  第1表の2 の総資産価額・取引金額、第4表の1、第5表の明細）で、自動計算欄・他表からの転記欄と、
  人が判断して入れる欄（従業員数・相続税評価額・評価方式・業種目番号）は載せない。
  明細行の表は列と選択肢・続紙の枚数欄まで辞書が持つ（行だけ増やすと画面にも印刷にも出ないため）
- 社員台帳が読む担当件数（`GET /stock-valuation-form/api/staff-directory/workload`。読むだけ・台帳ID と件数だけ）。
  進行中＝ゴミ箱を除く案件。リンク先は会社一覧を担当者で絞った `/stock-valuation-form/?assignee=staff:<台帳ID>`
  （URL の絞り込みは保存した絞り込みより優先し、選び直すと URL から外す）

## 技術スタック

| カテゴリ | 技術 |
|---|---|
| フロントエンド | Vite 7 + React 19 |
| バックエンド | Hono 4 + Prisma 6 |
| データベース | PostgreSQL 16（業種目マスタ・業種目別株価等と、評価案件） |
| 言語 | TypeScript 5 |
| スタイリング | Tailwind CSS v4 + カスタムCSS |
| フォント | Noto Sans JP（Google Fonts） |
| ドラッグ＆ドロップ | HTML5 ネイティブ（draggable 属性） |
| テスト | Vitest（＋ `tsc` の型検査） |
| 本番サーバー | Node（dist と API を 3014 で同時配信） |
| コンテナ | Docker (multi-stage build) |

## プロジェクト構成

```
src/
├── App.tsx                      # 画面の振り分け・タブ切替・印刷・ツールバー
├── main.tsx / main.css          # エントリ / Tailwind + 様式CSS
├── components/
│   ├── Navigation.tsx           # サイドバー
│   ├── ClientSummaryPage.tsx    # サマリー（A4）
│   ├── ConsistencyChecker.tsx   # 表をまたぐ整合性チェック
│   ├── IndustryYearNotice.tsx   # 業種目データの年分ずれの警告
│   ├── PrerequisitesDialog.tsx  # 入力前提の確認
│   ├── RequiredFieldNavigator.tsx / ShortcutHelp.tsx
│   ├── tables/                  # 様式ごとのグリッド定義
│   │   ├── Table1_1Grid.tsx     # 第１表の１（続紙対応）
│   │   ├── shared.ts            # 第３表・第６表 共通の適用方式セル
│   │   ├── companyFloatHeader.tsx
│   │   ├── table1-2/ table2/ table3/ table4/ table5/
│   │   ├── table6/ table7/ table8/   # table8 は第７表の３の実体
│   │   └── __tests__/           # 計算ロジックのテスト
│   └── ui/
│       ├── GridForm.tsx         # 様式グリッドの描画エンジン
│       ├── SheetOps.tsx         # 用紙間の操作帯（続紙の追加・削除）
│       └── formGeometry.ts      # 様式原本の実測mm座標
├── data/
│   ├── constants.ts             # タブ定義（TABS / NAV_TABS）
│   ├── shortcuts.ts             # キーボードショートカット（一覧と使い方で共用）
│   ├── industryDataset.ts       # 業種目データのビュー・検索
│   ├── IndustryDataProvider.tsx # API からの取得と供給
│   └── formQr.ts                # 印刷用QRコード
├── features/
│   ├── cases/                   # 会社一覧・年度一覧・新規案件・自動保存（useCases）
│   ├── help/                    # 使い方の画面（#help）と本文
│   ├── industryAdmin/           # 業種目データ管理画面
│   ├── intake/                  # 外から入った欄の印と「取込の確認」
│   ├── table5Paste/             # 第５表への決算書の貼り付け取込
│   └── pastedTable/             # 貼り付けた表の共通部品
├── shared/                      # 共通部品の写し（原本は tax_apps/shared。help-doc など）
├── hooks/
│   ├── useFormData.ts           # フォーム状態管理 + localStorage の作業中の写し
│   └── rollover.ts              # 翌年度更新
├── lib/                         # 計算・判定・整合性チェック・和暦など
└── types/form.ts                # TableId / FormData 型定義

server/                          # API（Hono + Prisma）
├── index.ts                     # エントリ（API + health + 本番の静的配信）
├── db.ts / seed.ts / wareki.ts / validation.ts
├── cases.ts                     # 案件の入力検証・楽観ロックの前提
├── fieldCatalog.ts              # 欄の辞書（MCP サーバー向け）
└── routes/
    ├── cases.ts                 # 案件の一覧・取得・作成・上書き・複製・ゴミ箱・復元
    ├── fieldCatalog.ts          # GET /field-catalog
    ├── industry.ts              # 業種目データの読み取りAPI
    └── industryAdmin.ts         # 業種目データの登録・訂正API
prisma/
├── schema.prisma / migrations/
└── industry-data/               # 業種目データの原本（Git 管理。年分ごとの JSON）
scripts/                         # 業種目データの CLI（pdf / save / export / import / reseed）
```

## Docker

起動・再ビルドはリポジトリのルートから `manage.sh` で行います。[ルートREADMEの共通ルール](../../README.md#ai-が守ること)も参照してください。

```bash
docker/scripts/manage.sh start stock-valuation-form          # dev
docker/scripts/manage.sh start --prod stock-valuation-form   # 本番
docker/scripts/manage.sh build stock-valuation-form          # 再ビルド（いま動いているモードを踏襲）
docker/scripts/manage.sh logs stock-valuation-form
# → http://localhost/stock-valuation-form/（ゲートウェイ経由。直接なら http://localhost:3014/stock-valuation-form/）
```

- **dev** は Vite が 3014、API が同一コンテナの 3114 で動き、`/stock-valuation-form/api/*` を Vite がプロキシします
  （`npm run dev:all`）。`src/` などは bind mount なので保存すれば反映されます
- **本番** は Node（`dist-server/index.js`）が 3014 でビルド済みの `dist` と API の両方を配信します。
  ソースはイメージに同梱されるので、**どの変更も `build` しないと入りません**。
  `POSTGRES_PASSWORD` が未設定だと起動に失敗するようにしてあります（`.env.example` 参照）
- どちらのモードでも `package.json` と `vite.config.ts` はイメージ同梱なので、変えたら `build` が要ります

### ポート・パス

| 項目 | 値 |
|---|---|
| アプリ | 3014（dev は Vite、本番は Node。`127.0.0.1` のみ公開） |
| API（dev のみ別ポート） | 3114 |
| PostgreSQL | 3016 → 5432（`127.0.0.1` のみ公開） |
| basePath | `/stock-valuation-form` |
| ネットワーク | `tax-apps-network`（external） |
| DB のボリューム | `stock-valuation-form-postgres` |
| Gateway | 登録済み（nginx から `/stock-valuation-form/` を転送） |

### docker-compose.yml のポイント

実体は [docker-compose.yml](docker-compose.yml) と [docker-compose.prod.yml](docker-compose.prod.yml) を参照してください。押さえておくところだけ:

| 設定 | 説明 |
|---|---|
| `svf-postgres` | `postgres:16-alpine`。アプリは `service_healthy` を待って起動。空のボリュームは `POSTGRES_INITDB_ARGS` で照合順序 `C` に初期化（既存のボリュームの移行は `manage.sh collation`） |
| `volumes`（dev） | `src/` `server/` `prisma/` `index.html` `scripts/` を読み取り専用マウント。書き込み可は `prisma/industry-data/`（`industry:save` の書き戻し先）と `output/`（JSON書き出し・PDFの受け取り口）だけ |
| `volumes`（本番） | `!override` で `prisma/industry-data/` と `output/` だけに絞る |
| `CHOKIDAR_USEPOLLING` | Windows の bind mount では inotify が届かないため（API の `tsx watch` 用）。Vite 側は `vite.config.ts` の `server.watch` に別途指定が要る |
| `allowedHosts` | `vite.config.ts` に `stock-valuation-form`。MCP サーバーがサービス名で dev へ繋ぐため（Vite 7 は localhost 以外の `Host` を 403 で弾く） |
| `healthcheck` | dev は API の `/api/health` と Vite の両方、本番は `/api/health` だけ。`/api/health` は業種目マスタの取込の失敗と DB への接続（`SELECT 1`）を見て、どちらかが駄目なら 503（マスタが空のまま・DB が落ちたまま静かに動くのを防ぐ） |
| `stock-valuation-form-test` | `profiles: ["test"]` の使い捨てサービス（dev ステージ・別タグの `image:`）。本番モードでもテストを回すため |
| `labels` | `tax-apps.autoheal: "true"`（ウォッチドッグの対象） |
| `init: true` | PID 1 問題を回避（本番は `init: false`） |

## バックアップと復元

共通のバックアップ手順と復元前の確認は [docker/RESTORE.md](../../docker/RESTORE.md) を参照してください。

- **全体バックアップに入るもの**: DB の `pg_dump`（`svf-postgres`。評価案件と業種目データ）と `.env`
  （`backup.sh` の `PG_TARGETS` / `SETTINGS_TARGETS`）
- **戻す**: `docker/scripts/manage.sh restore stock-valuation-form <バックアップ>`。`.env` の扱いは [共通手順](../../docker/RESTORE.md#env-の扱い)を参照してください。
- **評価案件は DB にしか無い**。業種目データは下のとおり Git にも原本があるので、DB を失っても起動時のシードで戻る

## サンプルJSONの読込

サンプルは [動作確認用ダミーデータ](sample-data/README.md) と [取込テスト用サンプル](test-data/import/README.md) にあります。

読み込み方は2つあります。

- **会社の一覧の「JSONから案件を作る」**（おすすめ）: 新しい案件として取り込むので、ほかの案件に影響しません
- **帳票の「その他」→「読込 (JSON)」**: いま開いている帳票の中身をまるごと置き換えます。案件を開いているときは
  その案件が上書きされる（自動保存で DB にも入る）ので、実際の案件を開いたまま使わないこと。
  入力が残っていれば、置き換える前に確認が出て現在のデータを JSON で書き出します

## 業種目データ

管理画面の「参考資料」から、国税庁の[類似業種の対比表（令和7年分）](public/industry-classification-comparison-2025.pdf)をダウンロードできます。
「PDFを開く・印刷」を選ぶと、別タブのPDFビューアーの印刷ボタンからファイルを保存せずに印刷できます。[日本標準産業分類（e-Stat）](https://www.e-stat.go.jp/classifications/terms/10)も同じ画面から開けます。

管理画面（`#industry-data`）の「AIでJSON抽出」で、Codex・Claude・GeminiにPDFと一緒に渡す共通プロンプトをコピーできます。
「業種目別株価等一覧表」の月別ブロック（①2年平均・②前年平均・⑤当月値）の対応と、未公表月を補完しないルールを含みます。
基礎情報と月別株価が別ページの「類似業種比準価額計算上の業種目及び業種目別株価等」の別紙にも対応します。
同じ年分・業種目番号でページを結び付け、上段の株価・下段の2年平均と、前年11・12月の株価を抽出する手順を含み、形式はAIが見出しから判別します。
推測は禁止し、原資料との全件照合・独立した再抽出との突合・最終JSONの全件照合の3工程と検証報告を必須にしています。不一致・未確認が残る場合は提出停止を指示します。
「抽出する月の範囲」で開始月・終了月を指定すると、その期間だけを収録する指示がプロンプトに追加されます。
生成されたJSONを資料と照合し、「JSONで入出力」→「JSONを取り込む」で登録します。

画面は「ファイル選択 → 取込方法 → 差分確認・登録」の3段階です。

| 取込方法 | 動作 |
|---|---|
| 未登録の月だけ追加（標準） | まだ1件も登録されていない年月だけ追加。登録途中の月も含め、登録済み月は変更しない |
| 指定月を上書き | 対象月の株価・2年平均を追加／更新。JSONにない行・対象外の月は維持 |
| 基礎情報を更新 | 選択した名称・分類・内容・B・C・D・前年平均だけ更新。月別株価は維持 |
| 年分まるごと復元 | この年分をJSONの内容に完全に置換。JSONにない業種目と月別株価は削除。他の年分は維持 |

未登録の年分では基礎情報と対象月を新規登録します。月指定は開始月・終了月の両端を含み、未入力・逆転・対象0件では登録できません。
差分はサーバーで計算し、追加・変更・削除・変更なし・対象外の項目数と変更前後の値を表示します。
確認後にデータや設定が変わると登録を拒否し、再確認を求めます。複数月・複数業種目の処理全体を1トランザクションで確定します。

既存年分を変更する前に、`output/industry-backups/`（ホストへマウント済み）に更新前の年分JSONを自動保存します。
保存に失敗した場合はDBを書き換えません。「更新前のバックアップから戻す」で一覧・ダウンロードし、年分まるごと復元で戻せます。
完全復元の実行には、削除項目の確認と対象年分の入力が必要です。これはDB全体のリストアとは別の、業種目1年分の復元です。

書き出し側は年分と月範囲を選べます。`transferScope.kind` が `full`（全月）または `partial`（月指定）で収録範囲を記録し、月指定JSONでの完全復元を拒否します。
旧形式JSONも読み込めますが、完全復元に使用する場合は年分全体が含まれていることを確認してください。

原本は `prisma/industry-data/*.json`（Git 管理）。起動時のシードが**未登録の年分だけ**取り込むので、
新しいDBでは起動時に収録済みの全月がそろいます。個々の会社の情報（評価案件）は DB にしか無く、ここには入りません（リポジトリは公開）。
令和8年9月・10月分は、既存DBにも起動時のマイグレーションで追加されます。`git pull` 後にリポジトリのルートで `./docker/scripts/manage.sh build stock-valuation-form` を実行すると、参考資料の画面と月別株価を利用できます。登録済みの株価は上書きしません。

```bash
cd apps/stock-valuation-form
docker compose exec stock-valuation-form npm run industry:save                        # DB → prisma/industry-data/（画面で足した・直したらこれをコミット）
docker compose exec stock-valuation-form npm run industry:reseed                      # 登録済みの年分をアーカイブで入れ直す（引数なしは一覧だけ。実行は -- --yes）
docker compose exec stock-valuation-form npm run industry:pdf -- output/<file>.pdf    # 国税庁の別紙PDFを JSON へ（アーカイブとの差分も出す。dev イメージ専用）
docker compose exec stock-valuation-form npm run industry:export                      # 全年分を output/industry-export/ へ（手元の控え）
docker compose exec stock-valuation-form npm run industry:import -- <file>            # 読み込み
```

- 毎月の別紙は増えるのが月の列だけなので、通常は `industry:pdf -- <pdf> --only-new-months` →
  `industry:import -- <file> --months-only` → `industry:save` の順
- CLIでは登録済みの年分へは `--months-only` で月別株価だけ上書きします（まるごと入れ直すなら `industry:reseed`）。
  管理画面の取込方法選択・差分確認・自動バックアップは `/industry-transfer/preview` と `/industry-transfer/apply` の経路です。
- `industry:pdf` は `pdfjs-dist`（devDependencies）を使うので、本番モードのコンテナでは動きません

## テスト

```bash
docker/scripts/manage.sh test stock-valuation-form
```

中身は `npm test`（`npm run typecheck && vitest run`。vitest は型を見ないので型検査も一緒に回す）。
dev なら稼働中のコンテナの中で、本番モードなら `stock-valuation-form-test` の使い捨てコンテナで走ります。
同じ対象が `.github/workflows/ci.yml` の matrix にもあります。

## CSSクラス規約

様式の罫線・セルは `GridForm` がインラインの CSS Grid で描くため、様式そのものに専用クラスはほとんど使いません。

| クラス | 用途 |
|---|---|
| `.gov-page` | A4ページコンテナ |
| `.gov-page--exact` | 様式原本と同じ実寸で描くページ（mm絶対配置・余白なし） |
| `.sheet-ops` | 用紙と用紙のあいだに置く操作帯（続紙の追加・削除） |
| `.app-tool-btn` | ヘッダー・ダイアログの操作ボタン |
| `.gf-alt-pick` | クリックで選べる分数（第４表の１ Ⓒ₁・Ⓒ₂） |
| `.no-print` | 印刷時に非表示 |
| `.print-only` | 印刷時のみ表示 |
