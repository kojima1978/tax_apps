# 必要書類管理

所得税・贈与税・相続税などの申告や、公正証書遺言の作成に必要な資料の準備・確認・管理を、1つの画面と共通マスタで行うWebアプリケーションです。

## 書類リスト種別

1ページ内でドロップダウン切替。localStorage で種別ごとにデータを自動保存。

| 種別 | 説明 |
|:-----|:-----|
| 所得税申告 | 所得税申告に必要な書類（対象年度の令和表記を自動反映） |
| 贈与税申告 | 贈与税申告に必要な書類 |
| 相続税申告 | 相続税申告に必要な全書類の管理（11カテゴリ） |
| 相続シミュレーション | シミュレーション用に必要最小限の書類（1カテゴリ・9書類） |
| 非上場株式評価 | 非上場株式評価に必要な書類の管理（5カテゴリ） |
| 公正証書遺言 | 公正証書遺言の作成に必要な書類と、お客様に伺う事項（6カテゴリ・23項目） |

## 主な機能

### 書類管理

| 機能 | 説明 |
|:-----|:-----|
| カード型UI | カテゴリごとの展開/折畳カード。統合前アプリの操作性を継承 |
| 書類の編集 | モーダルダイアログで書類名・説明・取得方法をカスタマイズ |
| カスタム書類追加 | 独自の書類をカテゴリに追加 |
| 個別名（具体名） | サブアイテムとして具体的な書類名を追加（CornerDownRight表示） |
| 行の操作アイコン | 編集・個別名追加・削除を各書類の右端に常時表示。メニューを開かず1回で操作可能 |
| ドラッグ&ドロップ | カテゴリ・書類それぞれD&Dで並び順を変更 |
| 代行可否設定 | 各書類の取得代行可否をワンクリック切替（青バッジ） |
| 提出済みチェック | 書類ごとのチェック + 提出日自動記録 + カテゴリ単位の全済みボタン |
| 緊急フラグ | 書類に緊急マークを設定（赤バッジ、印刷時も強調表示） |
| 対象外設定 | 不要な書類を対象外に（半透明+バッジ表示、印刷・進捗から除外） |
| カテゴリ無効化 | カテゴリ単位で対象外に設定（グレー表示、印刷時は非表示） |
| 書類・カテゴリ削除 | 確認ダイアログ付きの削除 |
| ゴミ箱・復元 | 削除した書類・カテゴリをゴミ箱へ退避。削除直後はトーストの「元に戻す」、後からはゴミ箱（ツールバー）から個別／一括で復元。種別ごとに localStorage 永続（直近50件）、JSON にも保存 |
| 進捗バー | カテゴリヘッダーにチェック進捗を表示 |

### UI機能

| 機能 | 説明 |
|:-----|:-----|
| Toast通知 | 操作結果をポップアップ通知（成功/エラー/情報） |
| サイドバー | 必要書類・相続税申告の取得案内・参考資料・マスタ管理・使い方・ポータルへの入口を左側に集約。下段に従業員登録・会社登録（新しいタブで開く） |
| 取得案内 | サイドバーから `/acquisition-guides` へ。お客様に取得していただく資料の案内を選び、白黒主体・重要箇所のみ赤の1種類1ページで印刷 |
| 参考資料 | サイドバーから `/resources` へ |
| 使い方 | サイドバーから `/help` へ。画面の地図・保存先・各操作・マスタ管理・困ったときを9節で説明。「印刷」で A4 縦・複数枚に刷れる（書類リストの A4 横とは別） |
| localStorage自動保存 | 種別ごとにデータを自動保存・復元 |
| マスタ管理 | `/masters` の「必要書類マスタ」「カテゴリーマスタ」「参考資料マスタ」「操作履歴」タブで一元管理。書類文言は下書き・公開・過去版復元、カテゴリーは追加・名称編集・並び替え・有効／無効・安全な削除、参考資料はファイル／外部リンクの登録・編集・並び替えに対応 |
| カテゴリーマスタ | 税目ごとに管理。所属書類があるカテゴリーを削除するときは、別カテゴリーまたは新規の「未分類」へ書類を移動してから削除する。無効カテゴリーは保持されるが、公開後の新規リストには表示しない |
| 事務所情報 | 社員台帳 `/staff-directory/` の会社情報を参照。接続失敗時は3秒でアプリ内の控えへ切り替え、印刷・Excel出力を継続する |
| 会社別公開範囲 | 社員台帳の会社IDを使い、必要書類は書類単位、参考資料は資料単位で「全社共通」または複数の指定会社を設定。APIの `companyId` 指定では全社共通＋対象会社の項目だけを返す |
| 操作者選択 | 書類マスタ管理の右上。全アプリ共通の部品（`shared/staff-directory/OperatorPicker.tsx`）で、社員台帳の在籍者から検索・部署別に選び、`tax-apps:operator-id` で端末に保存（同じブラウザの他アプリと共通）。**自分で選んだ人のときだけ名前を送る** ── 未選択や台帳に接続できないときは記録上「ローカル利用者」になる（一覧の先頭の人に化けさせない） |
| 監査ログ | 必要書類・参考資料の追加、編集、無効化、並び替え、公開、復元を変更前後のJSON・操作者・日時とともにSQLiteへ記録。履歴は画面から編集・削除不可 |
| 初期化 | 書類カスタマイズを標準状態に戻す（確認ダイアログ付き） |

### 出力機能

| 機能 | 説明 |
|:-----|:-----|
| Excel出力 | xlsx-js-style によるスタイル付きExcelファイル |
| 印刷/PDF保存 | A4横・1列のリスト型レイアウト（全書類／未提出のみを切替）。下部中央（紙の下端から約10mm）にページ番号（`1 / 3` の形） |
| JSON保存 | 設定をJSONファイルとして保存 |
| JSON読込 | JSONファイルから設定を復元（旧フォーマットの後方互換あり） |

### 参考資料（/resources）

#### 相続税対策の資料作成（/resources/strategy-table）

参考資料画面および参考資料マスタの「相続税対策の一覧表を作成」から開きます。

- ご提供の一覧表10項目をサンプルとして表示。「土地評価の精査（減額要因）」「小規模宅地等の特例」は含めません。
- Markdown表を貼り付けるか `.md` / `.txt`（1MBまで）を選び、「表を取り込む」で現在の表を置き換えます。チャットの `\|`・`\*`、太字、`<br>` を処理します。
- 4列の直接編集・行追加・削除（最大100項目）、資料タイトル・備考の入力に対応。
- スタイル付きExcel出力、A4横の印刷／PDF保存、再取り込み用の表原稿（TXT）の保存ができます。
- 「参考資料に登録」は、生成したExcelを添付済みの既存登録画面を開きます。タイトル・公開範囲を指定して登録するとSQLiteとアップロード領域に保存され、操作履歴も記録されます。
- 入力は画面を離れると消えます。表原稿を保存して再取り込みできますが、タイトル・備考は原稿には含みません。
- 税制の自動判定・自動更新は行いません。サンプル原稿・登録用Excelは [sample-data](sample-data/README.md) に同梱しています。

#### 登録済み資料

資料名または「表示・印刷」で全画面プレビューを開き、ヘッダーの「印刷」で直接印刷します。プレビューは一覧を保持したまま開くので、閉じる／Escで元のスクロール位置に戻れます。ダウンロードボタンと外部リンクは従来どおり利用できます。

- PDFはPDF.jsで各ページを描画し、印刷時は元の用紙サイズ・向きを維持。画像はA4縦で印刷します。フォント・日本語CMap・画像デコーダもローカルから配信し、CDNは使用しません。
- Excel・Word・PowerPoint・CSV・TXTは、内部ネットワーク専用の `document-converter`（Gotenberg 8.40.0、digest固定）でPDF化。ホストへのポート公開・外部接続はありません。マクロは既定で無効、外部URL取得は拒否します。
- アプリ製の相続税対策Excel（単一の「対策一覧」シート・指定4列）は実際のセル値から原稿を読み戻し、作成画面と共通の `StrategyDocument` で印刷。既存サンプルにも適用され、DB移行や再登録は不要です。その他のExcelはPDF化します。
- APIは `/api/resources/:id/preview`。有効な資料だけを返し、変換中に削除・差し替えられた資料も返しません。PDF・画像は `inline`、対策一覧表はJSONを返します。元の `/files/:filename` はダウンロード専用のままです。
- 変換キャッシュは `uploads/.preview-cache/`。原稿のSHA-256＋拡張子＋変換設定の版で識別し、差し替え時は再生成。同時要求はまとめ、成功時だけatomic renameで保存します。変換失敗時は再試行でき、途中のファイルは残しません。キャッシュの直接URL公開はありません。
- 入力50MB／出力PDF100MB、同時変換4件、変換タイムアウト65秒。画面は100ページ・総8000万画素までを144dpiで描画します。上限超過・パスワード付き・破損した文書はエラーを表示し、元ファイルのダウンロードを継続できます。
- 変換用コンテナの上限は1GB。`manage.sh build inheritance-tax-docs` でアプリと必要な依存サービスを反映します。変換方法や固定イメージを変更するときは `server/resourcePreview.ts` のキャッシュ版も更新してください。

専用ページで相続手続きに関する参考資料をダウンロード・閲覧する。**中身はサーバーの SQLite が持つ**（画面から追加・編集・無効化・復元・並び替えができ、ファイルはアップロードする）。

- 一覧・追加・編集・無効化・並び替えは `/inheritance-tax-docs/api/resources`、操作履歴と復元は `/inheritance-tax-docs/api/audit-logs`、ファイルは `/inheritance-tax-docs/files/<ファイル名>` から配る
- 参考資料の削除は物理削除せず無効化し、差し替え前を含む添付ファイルも監査・復元のため保持する
- 1件は「ファイル（PDF / Excel / Word / PowerPoint / CSV / 画像 / ZIP、50MBまで）」か「外部リンク」のどちらか。HTMLや実行形式は登録できない
- DB が空のときだけ、`server/db.ts` の初期データ18件を登録し、`public/files/` のファイルを `/app/data/uploads/` へ写す。あとから追加した「名義財産フローチャート」は既存DBにも移行処理で1回だけ登録する
- データはボリューム `inheritance-tax-docs-data`（`/app/data`）にあり、夜間バックアップの対象（`backup.sh` の `SQLITE_TARGETS`）

初期データ:

| タイトル | 形式 |
|----------|------|
| 相続・手続きスケジュール | PDF |
| 手続き＆チェックリスト | PDF |
| 相続税申告後サポート | PDF |
| 保険を使った相続税対策 | PDF |
| 不動産リスク診断チェック表 | PDF |
| 生計一親族チェックリスト | Excel |
| 名義預金、生前贈与について | PDF |
| 名義財産フローチャート | PDF |
| 預金移動調査について | PDF |
| 贈与契約書ひな形 | Word |
| 未分割申告の確認書 | Word |
| 申告完了までのスケジュール | Excel |
| 戸籍謄本の広域交付制度 | PDF |
| 法定相続情報証明制度 | PDF |
| 利用者識別番号とは | 外部リンク（国税庁） |
| 税務調査について | Word |
| 生前対策・遺言書 | PDF |
| 名義財産検討シート | Excel |

### 画面レイアウト

- **テーマカラー**: 緑（emerald）ベース
- **ヘッダーツールバー1行目**: タイトル、種別・会社切替、依頼者名・被相続人名・担当者の入力
- **ヘッダーツールバー2行目**: 左に印刷→全書類／未提出のみ→出力、右に展開→折り畳み→リセット→ゴミ箱。取得案内はサイドバーから開く
- **カテゴリカード**: ドラッグハンドル + 展開/折畳 + 丸数字 + カテゴリ名 + 進捗バー
- **書類カード**: チェック□ + 番号 + 書類名 + 状態切替（委任可/急/対象外） + 編集・個別名追加・削除の常時表示アイコン + 詳細 + 個別名

### 印刷対応（リスト型）

- **1行目**: チェック□ + 番号 + 書類名 + バッジ（急/取得代行可/追加）
- **2行目**: 説明（小さめグレー文字）
- **3行目**: 入手方法（「入手:」ラベル付き）
- 急フラグの書類は赤背景で強調
- 1列レイアウト
- 提出済み書類の非表示オプション

### 使い方（/help）

- 本文は `src/constants/helpContent.ts` の節の配列 1箇所。`HelpPage.tsx` は描くだけ（itcm の `/itcm/help` と同じ作り）
- 書くのはコードで確かめた事実だけ。画面の操作を変えたら該当する節も直す
- 印刷は `globals.css` 末尾の名前付きページ `@page help`（A4 縦）。規則は `.help-doc` の内側に閉じる
- `helpContent.test.ts` が節の id・番号・空欄・表の列数・節の相互参照・種別の網羅を検証する

## セットアップ

### Docker（推奨）

```bash
# 起動（いまのモードを変えるときもこれ。本番は --prod）
docker/scripts/manage.sh start --prod inheritance-tax-docs

# 再ビルド（稼働中のモードを踏襲）
docker/scripts/manage.sh build inheritance-tax-docs
```

http://localhost/inheritance-tax-docs/ でアクセスする（Nginx ゲートウェイ経由）。Docker の起動・反映は [ルートREADMEの共通ルール](../../README.md#ai-が守ること)を参照してください。

| モード | 中身 | メモリ |
|:--|:--|:--|
| dev | `npm run dev`（`tsx watch server/index.ts`）。Express に Vite をミドルウェアとして組み込み、画面と API を 3003 で配信。`src` / `server` / `public` / `index.html` を読み取り専用で bind mount（監視はポーリングなので編集は再起動なしで反映）。非 root（`node`） | 512M（ヒープ 384） |
| 本番 | ビルド済みの画面と API を Node（Express）が 3003 で配信。非 root（`node`） | 192M（ヒープ 128） |

ヘルスチェックは `/inheritance-tax-docs/api/health`。DB（`/app/data/resources.sqlite`）を開いて読めることに加え、
DB ファイルと `/app/data` に書けるかまで見て、使えなければ `503 {"status":"degraded","database":"EACCES"}` のようにエラーコードを返します。

## 技術スタック

| カテゴリ | 技術 |
|:--------|:-----|
| ビルドツール | Vite 6 |
| UI | React 19, Tailwind CSS v4 |
| サーバー | Express 5, better-sqlite3（参考資料）, multer（アップロード） |
| 言語 | TypeScript 5.9 |
| ルーティング | react-router-dom 7 |
| D&D | @dnd-kit/core + @dnd-kit/sortable |
| Excel出力 | xlsx-js-style |
| アイコン | Lucide React |
| Docker | Port 3003, basePath: /inheritance-tax-docs |

## プロジェクト構造

```
inheritance-tax-docs/
├── src/
│   ├── App.tsx                          # ルーティング（/・/resources・/masters・/power-of-attorney・/help）
│   ├── main.tsx                         # Reactエントリポイント（BrowserRouter）
│   ├── globals.css                      # グローバルスタイル（印刷・アニメーション）
│   ├── components/
│   │   ├── EditableListStep.tsx          # メインページコンポーネント（状態・DnD・モーダル統合）
│   │   ├── ResourcesPage.tsx            # 参考資料ページ（API から一覧、追加・編集・削除・並び替え）
│   │   ├── HelpPage.tsx                 # 使い方（/help。helpContent.ts の節を描くだけ）
│   │   └── ui/
│   │       ├── EditToolbar.tsx           # ヘッダーツールバー（種別切替・入力欄・アクション）
│   │       ├── SortableCategoryCard.tsx  # カテゴリカード（D&D・展開/折畳・進捗バー）
│   │       ├── SortableDocumentItem.tsx  # 書類カード（チェック・バッジ・詳細・個別名）
│   │       ├── PrintSection.tsx          # 印刷専用リスト型レイアウト
│   │       ├── DocumentFormModal.tsx     # 書類追加/編集モーダル
│   │       ├── TrashModal.tsx           # ゴミ箱（削除した書類・カテゴリの復元）モーダル
│   │       ├── EditableInput.tsx         # インライン編集/追加入力
│   │       ├── AddCategoryForm.tsx       # カテゴリ追加フォーム
│   │       ├── ConfirmDialog.tsx         # 確認ダイアログ（削除/リセット/インポート/エラー）
│   │       ├── Dialogs.tsx              # ダイアログ群コンテナ
│   │       ├── Toast.tsx                # Toast通知コンテナ
│   │       ├── EmptyState.tsx           # 空状態表示
│   │       └── VerticalDivider.tsx      # 縦区切り線
│   ├── constants/
│   │   ├── index.ts                     # 型定義（EditableDocument, EditableCategory等）・ストレージキー・会社情報
│   │   ├── documents.ts                 # 相続税申告の書類マスターデータ（11カテゴリ）
│   │   ├── simplifiedDocuments.ts       # 相続シミュレーションの書類マスターデータ（1カテゴリ）
│   │   ├── unlistedStockDocuments.ts    # 非上場株式の書類マスターデータ（5カテゴリ）
│   │   ├── notarialWillDocuments.ts     # 公正証書遺言の書類マスターデータ（6カテゴリ）
│   │   ├── listNotices.ts               # 種別ごとの注意書き（印刷と Excel の両方が読む）
│   │   ├── excelStyles.ts              # Excelスタイル定義
│   │   ├── messages.ts                 # Toast・ダイアログメッセージ定数
│   │   └── helpContent.ts              # 使い方の本文（節の配列。helpContent.test.ts で形を検証）
│   ├── hooks/
│   │   ├── useInheritanceTaxGuide.ts    # メイン状態管理（種別切替・localStorage・Excel出力）
│   │   ├── useEditableListEditing.ts    # 編集操作統合（サブフック合成）
│   │   ├── useDocumentEditing.ts        # 書類レベル操作（チェック・フラグ・個別名）
│   │   ├── useCategoryEditing.ts        # カテゴリレベル操作（展開・無効化・追加・削除）
│   │   ├── useDragAndDrop.ts            # D&D状態管理（カテゴリ+書類の二重レベル）
│   │   ├── useJsonImportExport.ts       # JSON保存/読込（旧フォーマット後方互換）
│   │   ├── useDeleteConfirm.ts          # 削除確認状態管理
│   │   ├── useOverlayDismiss.ts        # 背景を押し始めたときだけモーダルを閉じる（ドラッグ選択の誤閉じ防止）
│   │   └── useToast.ts                 # Toast通知管理
│   └── utils/
│       ├── editableListUtils.ts         # 純粋関数CRUD操作（カテゴリ・書類・個別名）
│       ├── excelExporter.ts             # Excel出力ロジック
│       ├── exportFileName.ts            # 出力ファイル名（R081005_名前_アプリ名.ext）
│       ├── helpers.ts                   # 日付フォーマット・丸数字等ユーティリティ
│       └── jsonDataManager.ts           # JSON保存/読込/バリデーション
├── server/
│   ├── index.ts                         # Express 5（API・アップロードファイル・本番の画面配信）
│   ├── db.ts                            # SQLite（better-sqlite3）・スキーマ・初期データ（18件）・health 用の書込み確認
│   └── routes/
│       └── resources.ts                 # 参考資料の CRUD・並び替え（multer でアップロード、上限50MB）
├── public/
│   └── files/                           # 参考資料の初期ファイル（17件。DB が空のときだけ uploads へ写す）
├── Dockerfile                           # base → deps → dev / builder → runner
├── docker-compose.yml                   # dev（bind mount・ボリューム inheritance-tax-docs-data）
├── docker-compose.prod.yml              # 本番オーバーライド（runner・Node が画面と API を配信）
├── tsconfig.server.json                 # サーバーのビルド設定
├── vite.config.ts                       # Vite設定（basePath, エイリアス）
└── package.json
```

### アーキテクチャ

```
App.tsx（react-router-dom）
├── / → EditableListStep.tsx（メインコンポーネント）
├── /resources → ResourcesPage.tsx（参考資料。/api/resources を読む）
├── /masters → MasterDataPage.tsx（マスタ管理のタブ群）
├── /power-of-attorney → 別アプリ /power-of-attorney/ へリダイレクト
├── /power-of-attorney/principals → PoaPrincipalsPage.tsx（被相続人DB・委任者DB）
├── /help → HelpPage.tsx（使い方。本文は constants/helpContent.ts）
│
└── EditableListStep.tsx
    ├── useInheritanceTaxGuide — 状態管理（種別切替・localStorage・出力）
    ├── useEditableListEditing — 編集操作統合
    │   ├── useDocumentEditing — 書類操作（チェック・フラグ・個別名）
    │   ├── useCategoryEditing — カテゴリ操作（展開・無効化・名前変更）
    │   ├── useDeleteConfirm — 削除確認
    │   └── useJsonImportExport — JSON保存/読込
    ├── useDragAndDrop — D&D
    ├── useToast — Toast通知
    │
    ├── EditToolbar — ヘッダーツールバー
    ├── SortableCategoryCard — カテゴリカード（DnDContext内）
    │   └── SortableDocumentItem — 書類カード
    ├── DocumentFormModal — 書類追加/編集モーダル
    ├── PrintSection — 印刷専用セクション
    ├── Dialogs — ダイアログ群
    └── ToastContainer — Toast通知
```

### JSONデータ形式（v2.0）

```json
{
  "version": "2.0.0",
  "exportedAt": "2026-03-28T00:00:00.000Z",
  "docListType": "inheritance-tax",
  "clientName": "山田 太郎",
  "deceasedName": "山田 一郎",
  "personInCharge": "佐藤 花子",
  "personInChargeContact": "088-632-6228",
  "documentList": [
    {
      "id": "...",
      "name": "マイナンバー・印鑑証明書",
      "documents": [
        {
          "id": "...",
          "name": "相続人全員のマイナンバー資料のコピー",
          "description": "マイナンバーカード、住民票等",
          "howToGet": "お手元にあるものをご用意ください",
          "canDelegate": false,
          "checked": true,
          "checkedDate": "2026/03/28",
          "excluded": false,
          "urgent": false,
          "specificNames": [
            { "id": "...", "text": "山田 太郎のマイナンバーカード" }
          ],
          "isCustom": false
        }
      ],
      "isExpanded": true,
      "isDisabled": false
    }
  ]
}
```

> `documentList` に加えて、ゴミ箱（削除した書類・カテゴリ）を `trash` 配列として任意で含みます。`trash` の無い旧JSONも読み込めます（後方互換）。

旧フォーマット（v1.0 overlay-maps形式）のJSONファイルもインポート可能（後方互換）。
