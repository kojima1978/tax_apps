# Tax Apps - docker/scripts ディレクトリ

このディレクトリには Tax Apps の運用・バックアップ・監視を担う **28 ファイル**（`lib/` の3件と `tests/` の1件を含む）が含まれています。

詳しい操作手順は親ディレクトリの [`docker/README.md`](../README.md) を参照してください。本ファイルは scripts ディレクトリ内の各ファイルの役割を整理した目次です。

## 設計方針

- **本体は `.sh` / `.ps1`**: ロジックは本体スクリプトに集約
- **`.bat` は Windows 補助ラッパー**: Git Bash 経由で `.sh` を、または PowerShell 経由で `.ps1` を呼び出す
- **ASCII-only な `.bat`**: 日本語を含むと CMD.exe の Shift-JIS 解釈で文字化け・行読みバグが起きるため、`.bat` 内は ASCII のみ（日本語は呼び出し先の `.sh` / `.ps1` に集約）

---

## 1. 運用・管理（メイン）

### 本体スクリプト

- **`manage.sh`** ← **本体**
  全アプリの起動・停止・再ビルド・ログ・状態確認・バックアップなどを統合管理する Bash 本体。`APPS` 配列の15件（14アプリ＋ゲートウェイ）を正しい順序で起動・停止する。
  - `manage.sh test [app]`: **稼働中のコンテナの中で** テストを実行する。対象は冒頭の `TEST_TARGETS`
    （`アプリ名:コンテナ名:コマンド`）で定義し、省略時は全件。ローカルに `node_modules` を作らないための経路で、
    同じ一覧が `.github/workflows/ci.yml` の matrix と対になっている（**片方だけに足すと preflight が WARN を出す**）。
  - `manage.sh prune`: 掃除。**dangling イメージ（168時間以上前）と、上限を超えたときの
    ビルドキャッシュだけ**を消す（実体は `lib/ops-common.sh` の `ops_docker_prune`）。
    **ビルドキャッシュの prune にフラグを渡してはいけない** —— Docker Desktop の builder では
    `--max-used-space` / `--filter until=…` のどれを渡しても**何も消さずに 0 を返す**（実測）。
    ここがそれで、毎回成功を記録しながら 61.22GB まで積み上がっていた。いまは `docker buildx du` の
    **Private** が上限（既定10GB）を超えたときだけフラグ無しで丸ごと落とす。**ボリュームには触らない**。
    これは手で叩くための口で、無人側は `due` が同じ関数を独立した項目として呼ぶ（144時間しきい値）。
  - `manage.sh start --prod [app]`: 本番モードで起動する。**`manage.sh` が知っている本番の形は
    `docker-compose.prod.yml` のオーバーレイ1つだけ**（モード→ファイル列の変換は
    `compose_files_for_app` の1箇所）。`profiles` で隠した別サービスとして本番を建てても
    どの経路からも届かないので、**オーバーレイが無いアプリは「本番で起動した」と書かずに
    WARN を出して dev として上げる** —— bank-analyzer-django（段階8で削除済み）がその形で、
    `start --prod` は「起動[本番]」と出しながら Django の開発サーバを上げ続けていた
    （モード記録とコンテナは dev で正しく、出力だけが嘘をついていた）。
    `preflight` のチェック18が `APPS` 全アプリ分のオーバーレイの有無を毎回突き合わせる。
  - 本番で必須のシークレットは**2つの表**から用意する（`ensure_production_env`）。DB の
    パスワードは **`POSTGRES_APPS`**（既存ロールへ `ALTER ROLE` も当てるため。`.env` のキー名が
    `POSTGRES_PASSWORD` でないアプリは6番目にキー名、DB ユーザー名が固定なら7番目に書く）、
    それ以外は **`PROD_SECRETS`**（いまは該当なしで空。Django 版 bank-analyzer の `DJANGO_SECRET_KEY` が唯一の登録だった）。開発用の既定値のままなら
    一意の値を生成して `.env` へ書き戻す —— 各アプリの entrypoint は既定値のままの本番起動を
    拒否し、弾かれた側は restart を繰り返すだけで画面には何も出ない。
    **`-f docker-compose.prod.yml` を手で並べて叩くとこれが丸ごと飛ぶ。**
  - `manage.sh alert`: デスクトップの警告ファイルを `last-run` から作り直す（下記「失敗の見える化」）。
    Docker に一切触れず操作ロックも取らないので、**エンジンが落ちている最中でも呼べる**。
  - `manage.sh due`: **期限切れの無人処理だけ**を実行する（実体は `backup.sh due`）。
    何を実行するかはスケジュールではなく `last-run` の記録が決める ——
    前回の成功から20時間以上経っていればバックアップ、168時間以上経っていればリストア訓練、
    144時間以上経っていれば Docker の掃除、3時間以上経っていれば画面のリロードループの検知と社員台帳の連携の検査。
    **各項目は互いの成否に依存しない**（ドリルが失敗した
    回に掃除まで止まると、駆動元が1つしか無かった以前の形に戻る）。
    ウォッチドッグがデスクトップの警告を書き直す**前**に呼ぶ入口で、手で叩いても同じ（二重には走らない）。
  - `manage.sh loop-check`: 画面のリロードループを検知する。判定はゲートウェイのアクセスログ
    （`/dev/stdout` への symlink なのでファイルではなく `docker logs` から読む）で、
    **同じ画面が1分に60回以上**なら検知（実測値は345回/分）。`_next/` と `/api/` と拡張子付きは数えない。
    リンクの先読み（`?_rsc=`）は画面の表示と合算しない。
    見つけたら `docker/logs/reload-loop/<日時>/` にゲートウェイとそのアプリの dev サーバのログを
    丸ごと残す（10件まで）。URL からアプリを引く表は持たず `upstreams.conf` の `$app_backend`
    レジストリを読む。**窓は5時間**でウォッチドッグの間隔より広いので、tick の間だけ起きて収まった
    ループも拾える代わりに、直ったあとも窓から外れるまで警告が残る。
    **Docker の操作ロックを取らない**（ログを読むだけ）。
  - `manage.sh link-check`: 社員台帳と各アプリの連携（担当者・部署の写し、担当件数の読み取り）で
    **30分以上続いている失敗**（`TAX_APPS_LINK_ALERT_MINUTES`）を台帳の `GET /api/link-health/alerts` から読み、
    `last-run/staff-links` に残す（デスクトップの警告には1連携1行で出る）。判定は台帳のサーバの記録だけで、ここでは何も判定しない。
    台帳が止まっていれば検査せず ok（台帳の停止はチェック20と `recover` が見る）。**操作ロックを取らない**（API を読むだけ）。

### Windows 補助ラッパー

- **`manage.bat`**
  `manage.sh` を Git Bash 経由で呼び出す薄い ASCII ラッパー。ダブルクリックで開発モード起動（`manage.sh start`）。引数転送対応。

### ワンクリックショートカット（ダブルクリック用）

- **`start-prod.bat`**
  `manage.bat start --prod` を呼ぶ。全アプリを本番モードでビルド + 起動。

- **`stop.bat`**
  `manage.bat stop` を呼ぶ。全アプリの **コンテナを停止する（削除はしない）**。データボリュームも消えない。コンテナ削除は `manage.sh down`、ボリューム削除は `manage.sh clean`。

- **`status.bat`**
  `manage.bat status` を呼ぶ。全アプリのコンテナ状態（Up/Exited 等）を一覧表示。

---

## 2. バックアップ関連

### 本体スクリプト

- **`backup.sh`** ← **本体**
  バックアップ・リストア・リストア訓練・新しい PC への復元・外部コピー先の設定を統合した Bash 本体。**ホスト側で実行**（Git Bash または Linux）。
  - `backup.sh backup`: 全データの暗号化完全バックアップ
  - `backup.sh itcm`: `backup` と同じ（`backup-db.bat` の入口。旧タスク名の名残）
  - `backup.sh restore [app|--all] [backup] [--yes] [--from DIR]`: アプリ単位のリストア（そのアプリだけ止める・件数照合・healthy 待ち。`--env-only` / `--with-env`。`--from` で USB などから直接。手順は `docker/RESTORE.md`）
  - `backup.sh newpc [backup] [--from DIR] [--check] [--dev|--prod] [--yes]`: 新しい PC で全部戻す（`.env` → `manage.sh start --recorded` → `restore --all`）
  - `backup.sh verify <file>`: データを上書きせず復号とSHA-256検証
  - `backup.sh drill [file]`: リストア訓練。引数省略で最新のバックアップが対象
  - `backup.sh due`: 期限切れのものだけ実行（バックアップ20時間・訓練168時間・掃除144時間・ループ検知3時間・社員台帳の連携3時間）。ウォッチドッグ用
  - 暗号鍵: `~/.tax-apps/backup.key`（リポジトリ外、別媒体への保管必須）

  対象は `backup.sh` 冒頭の 4 つの配列で定義する。DBを持つアプリを追加したら、ここに1行足すこと。
  - `PG_TARGETS`: ITCM / Bank Analyzer / Private Banking / Stock Valuation Form の PostgreSQL
  - `SQLITE_TARGETS`: Insurance / Inheritance Tax Docs の SQLite
  - `BIND_TARGETS`: ITCM の Excel テンプレート（`.gitignore` 対象なので Git には無い。bank-analyzer の `data/` は React 版では使わないので外した）
  - `SETTINGS_TARGETS`: 各アプリの `.env`

### 世代保持（GFS）

保持は **日次7本 + 週次4本 + 月次6本**（`FULL_BACKUP_RETENTION_DAYS` /
`WEEKLY_BACKUP_RETENTION_WEEKS` / `MONTHLY_BACKUP_RETENTION_MONTHS`）。

日次7本だけでは「7日以内に気づけた障害」しか戻せない。取り込みミス・誤削除・DBの論理破損は
静かに進むので、気づくまでに数週間かかることがあり、そのときには7本すべてが**壊れた後の状態**になっている。

- 週次は各週（月曜起点）の最も新しい1本、月次は各月の最も新しい1本を「代表」として残す
- 代表は日次と同じ実体を指すので、増える容量は**日次から落ちた代表のぶんだけ**
- `pre-restore_*`（リストア直前の退避）は GFS の対象外で、従来どおり日数だけで消える

### 外部コピー（別ドライブ／NAS）

同じPCの `docker/backups/` にしか無いバックアップは、ドライブが壊れた瞬間にバックアップごと消える。
ランサムウェアなら暗号化済みアーカイブごと持って行かれる。

コピー先は **`set-backup-usb.bat`（`manage.sh usb`）で選ぶ**。ドライブの一覧から番号で選ぶと
`<ドライブ>:\tax-apps-backup` を作って書き込みを確かめ、**`~/.tax-apps/backup-external-dest`**
（リポジトリ外のテキストファイル、1行目がパス、2行目が `# id:`）へ保存する。
`--set DIR` / `--show` / `--copy-now` / `--off` でも叩ける（`--off` は設定を `.off` へ退けるだけで、
コピー先の中身は消さない）。

- **ドライブ文字が変わっても追いかける**。コピー先に目印 `.tax-apps-backup-id`（中身は設定の `# id:`）を
  置き、設定のパスが無いときは c〜z の同じパスを探して**目印が一致したときだけ**採り、設定を書き換える。
  同じフォルダ名の別の USB を黙って使わないため。`# id:` の無い古い設定は、次に写したときに目印が付く
- 本体（リポジトリ）と同じドライブを選ぶと警告し、一覧から選んだときは `y/N` で確かめる

- **未設定なら何もしない**。警告も記録も出さないので、使わない環境では存在しないのと同じ
- 設定されているのに書けないときだけ `backup-external` に記録が残る
  （`unavailable` = コピー先が見つからない / `failed` = コピーに失敗）。
  「設定したつもりで効いていない」が一番危ないため
- リポジトリ外に置くのは、**リポジトリが公開**で NAS 名やユーザー名を含むパスを載せられないから。
  環境変数ではなくファイルなのは、スケジュールタスクが環境変数を持たずに起動するため
  （`TAX_APPS_BACKUP_EXTERNAL_DEST` でも上書きできるが、手動実行向け）
- コピー先でも同じ GFS で世代を絞る

### リストア訓練（drill）

`verify` は「復号できてハッシュが一致する」ことまでしか保証しない。ダンプが本当にリストア可能な
SQL かどうかは別問題なので、`drill` が実際に復元して確かめる。

- PostgreSQL: 使い捨ての `pgvector/pgvector:0.8.7-pg16-bookworm`（銀行分析の `vector` 拡張も復元できるもの） コンテナを起動し、`psql -v ON_ERROR_STOP=1` で
  ダンプを流し込む。復元後にテーブル数と行数を数え、0 件なら失敗扱い。
- SQLite: アーカイブを展開したコピーを稼働中コンテナの `/tmp` へ置き、readonly で開いて
  `integrity_check` とテーブル数を確認する（`better-sqlite3` がアプリイメージにしか無いため）。
- **稼働中のDBには一切触れない**。ドリル用コンテナは `tax-apps-network` に繋がず、ポートも公開しない。
- **前の回の残骸は入口で掃く**。復号した平文は `docker/backups/.restore-work.XXXXXX` に展開され、
  後始末は `trap ... EXIT INT TERM` だが、タスクスケジューラに殺された回は trap が1つも走らない
  （2026-10-04 の中断でできた 17MB の平文が暗号化アーカイブの隣に9日間残っていた）。
  `extract_encrypted_backup` の入口で `sweep_stale_restore_work` が、**鍵の確認より先に**前の回の
  残骸を消し、件数を `last-run` の detail に `swept=N` で出す（黙って消すと「毎回殺されている」
  ことが誰にも見えなくなる）。`restore` と `drill` の両方がここを通る。
- **Docker の掃除はここにはぶら下がっていない**（`cmd_due` の独立した項目）。以前はドリルの
  最後の1行だったが、ドリル自身の記録はその手前で書かれるため、2026-10-04 にドリル成功の直後
  （ビルドキャッシュの削除中）にプロセスが落ちたとき**ドリルは ok のまま掃除だけ記録を失い**、
  呼ぶ経路が「次に成功する週次ドリル」しか無かったので9日間直せなかった。

### Windows 補助ラッパー

- **`backup-db.bat`**
  `backup.sh itcm` を Git Bash 経由で呼ぶ ASCII ラッパー。**手でダブルクリックするとき用**。
  スケジュールタスクからは呼ばれない（無人実行はウォッチドッグの `due` 経由）。

- **`restore-drill.bat`**
  `backup.sh drill` を Git Bash 経由で呼ぶ ASCII ラッパー。同じく手動の入口。

- **`restore.bat`**
  `backup.sh restore` を Git Bash 経由で呼ぶ ASCII ラッパー。引数なしでダブルクリックすると
  場所（`docker/backups` / 最新の写し / 外部コピー先 / USB）・アプリ・バックアップを一覧から選ぶ。
  手順は `docker/RESTORE.md`。

- **`restore-new-pc.bat`**
  `backup.sh newpc` を Git Bash 経由で呼ぶ ASCII ラッパー。新しい PC で、鍵と Docker の確認 →
  場所とバックアップを選ぶ → 整合性の確認 → 一覧を見て `y` → 無い `.env` を置く →
  バックアップに記録された各アプリのモード（`app-modes/`）で起動 → healthy を待つ → `restore --all`。
  `--check` で一覧まで出して何も変えずに終わる。手順は `docker/RESTORE.md` の手順 B。

- **`set-backup-usb.bat`**
  `backup.sh usb` を Git Bash 経由で呼ぶ ASCII ラッパー。外部コピー先（USB / NAS）をドライブの
  一覧から選び、そのまま最新のバックアップを1本写せる。上の「外部コピー」を参照。

- **`setup-mcp.bat`**
  `setup-mcp.sh` を Git Bash 経由で呼ぶ ASCII ラッパー。MCP サーバー（株式評価明細書への取込）の
  イメージを作り、共有ネットワークを用意し、Claude デスクトップの設定へ `tax-apps` を登録する。
  **既存の設定はマージ**（ほかの MCP サーバーも `mcpServers` 以外の項目も消さない）、
  **変更前の控えつき**、同じ内容なら書かない、読めない JSON なら1バイトも書かずに中止（終了コード 3）。
  登録するのは `docker run` ではなく起動役 **`mcp-launch.bat`**（`cmd.exe /d /c <絶対パス>`）で、
  Claude デスクトップが Docker Desktop より先に起きても `mcp-wait-docker.ps1` が最長50秒待つ。
  手順は `apps/mcp-server/README.md`。

### 廃止したタスク登録（バックアップ・リストア訓練）

**2026-10-11 に廃止**。`Tax Apps Daily Backup`（毎日3:00）と
`Tax Apps Weekly Restore Drill`（毎週日曜4:00）は固定時刻のスケジュールタスクだったが、

- PC が深夜に起きていないので定刻にはほぼ走らず（記録に残る9回のうち定刻は1回だけ）、
- ログオン直後にウォッチドッグと同時に発火して**同じ操作ロックを取り合い、負けた回が
  丸ごと消えていた**（ドリルは2週連続、復旧は通算25回）

という状態だった。定刻に意味が無いのに競走だけ起こしていたので、無人処理の駆動元は
**ウォッチドッグ1つ**に統合した。何をいつ走らせるかは `manage.sh due` が `last-run` の
鮮度で決める（バックアップ20時間・訓練168時間・掃除144時間・ループ検知3時間・社員台帳の連携3時間）。

- **`register-backup-task.ps1`** / **`register-restore-drill-task.ps1`**
  `-Unregister` 専用として残してある。引数なしで呼ぶと廃止の旨を出して終了コード 1 を返す。
  登録側の `.bat`（`register-backup-task.bat` / `register-restore-drill-task.bat`）は削除済み。

- **`unregister-backup-task.bat`** / **`unregister-restore-drill-task.bat`**
  **既に登録済みの PC から外すための入口**。表から消すだけでは、登録済みの PC では
  黙って動き続けて競走も残る。残っていたら `manage.sh status` と `preflight` の両方が
  `OPS_RETIRED_TASKS`（`lib/ops-common.sh`）を見て警告する。自動では消さない ──
  無人処理がスケジュールタスクを勝手に削る形は、それ自体が怖い。

---

## 3. 監視・自動復旧（Docker Desktop ウォッチドッグ）

### 重要

監視対象は **Docker Desktop daemon 自体**（`docker info` の応答性）と、`tax-apps.autoheal=true` ラベル付きコンテナの health 状態です。unhealthy コンテナの再起動はホスト側の Docker CLI から実行し、コンテナへ Docker socket は渡しません。

### 本体スクリプト

- **`docker-watchdog.ps1`** ← **本体**
  `docker info` で Docker Desktop daemon の応答を確認し、2 回連続失敗（タイムアウト or 非 0 終了）時に復旧処理を実行する PowerShell 本体。daemon が正常な場合は、`tax-apps.autoheal=true` ラベル付きの unhealthy コンテナをホスト側 Docker CLI で再起動する。
  - **復旧手順**:
    1. Docker 関連プロセスを kill（`Docker Desktop`, `com.docker.backend`, `com.docker.build`, `docker-sandbox`, `docker`）
    2. `com.docker.service` 再起動（管理者権限必須）
    3. `wsl --shutdown` で WSL バックエンドをリセット
    4. `Docker Desktop.exe` 起動
    5. 最大 300 秒間 healthy 待機
  - **クールダウン**: 直近 45 分以内に再起動済みなら復旧をスキップ
  - **状態ファイル**: `docker/logs/docker-watchdog.state.json`（直近の再起動時刻を記録）
  - **ログ**: `docker/logs/docker-watchdog.log`（1MB でローテーション・`.1`〜`.3` を保持）
  - **無人処理の出力**: `docker/logs/unattended-work.log`（`due` / `recover` が印字した全文。1MB でローテーション・`.1`〜`.3` を保持）。要約の1行だけでは失敗の原因が追えないため
  - **ロック**: `docker/logs/docker-watchdog.lock`（多重起動防止）
  - **直近結果**: `docker/logs/last-run/watchdog`（`manage.sh status` / `preflight` が読む。下記参照）

### Windows 補助ラッパー

- **`docker-watchdog.bat`**
  `docker-watchdog.ps1` を呼ぶ **手動実行用** ラッパー（`-DryRun` などの動作確認用）。タスクスケジューラからは `.ps1` が直接呼ばれるため、自動運用では未使用。

### タスク登録（定期監視）

- **`register-docker-watchdog-task.ps1`** ← **本体**
  `docker-watchdog.ps1` を **4時間毎・0時起点の繰り返し**（既定 `$IntervalHours = 4` → 0:00 / 4:00 / 8:00 / 12:00 / 16:00 / 20:00）で実行する Windows スケジュールタスクを登録する PowerShell。**昇格不要**（`RunLevel Limited`）。`-Unregister` スイッチで削除。
  - **なぜ固定時刻（Daily）ではなく繰り返しか**: 一度は「1日4回の Daily トリガー」にしていたが、これは誤りだった。Daily トリガーはその時刻に PC が起きていなければ `StartWhenAvailable` の追いつき実行しか頼りが無く、**この PC ではそれが当てにならない** —— 2026-09-28 は 08/12/16/20 の4回すべてが追いつきもせず捨てられ、`NextRunTime` が翌日へ飛んだ。繰り返しトリガーにはその失敗の形が無く、復帰後は間隔以内に必ず次の tick が来る。
  - **アンカーを `(Get-Date).Date`（= 0:00）に固定しているのが要点**。当初 Daily へ逃げた理由は「`-Once -At (Get-Date)` は登録した瞬間が起点なので、`backup.sh` がタスク消失時に引数なしで再登録するたびに実行時刻が深夜へ勝手にずれる」だったが、起点を日付の0時に固定すれば何度再登録しても同じ時刻に落ちる。
  - **なぜ4時間か**: 復旧は設計上2回の実行で1組になる。1回目が起動したコンテナは healthcheck の `start_period` 中で `unhealthy` にならないので、再起動の対象になるのは**次の実行**。2回/日だとその「次」が最大12時間先で、起動はしたが healthy にならないコンテナが半日放置されていた。
  - **間隔を変えるときは `$IntervalHours` の既定値を直すこと**。登録済みタスクだけ変えても、次に `backup.sh` が再登録した時点で既定値に戻る。24 を割り切る値（1/2/3/4/6/8/12）しか受け付けない —— 割り切れないと毎日 tick の時刻がずれていく。

- **`register-docker-watchdog-task.bat`**
  `register-docker-watchdog-task.ps1` を呼ぶラッパー。ダブルクリックで登録（**UAC 不要**）。
  - 昇格が要らなくなったのは意図的。昇格必須だった頃は「消えたら管理者ダブルクリックでしか戻せない」状態で、**実際に2回消えて数ヶ月間無防備だった**。

- **`unregister-docker-watchdog-task.bat`**
  `register-docker-watchdog-task.ps1 -Unregister` を呼ぶラッパー。ダブルクリックでタスク削除。

### 登録状況の確認（重要）

自動復旧は **① `tax-apps.autoheal=true` ラベル** と **② スケジュールタスク登録** の2段構えで、どちらか一方でも欠けると何も起きない。しかも欠けていること自体はどこにも表示されないため、過去にタスク未登録のまま数ヶ月気づかなかったことがある。

`manage.sh status` の末尾で両方を確認できるようにしてある:

```
自動復旧（ウォッチドッグ）:
  復旧・無人処理（4時間毎・0時起点）: 登録済み（Tax Apps Docker Watchdog）
  ログオン時の起動と復旧: 登録済み（Tax Apps Startup）
  autoheal ラベル: 稼働中の healthcheck 付きコンテナすべてに付与済み
  直近の実行結果:
    ウォッチドッグ: ok（2026-09-21 08:00・3時間前） mode=periodic docker=healthy
    復旧(recover) : ok（2026-09-21 08:00・3時間前） recovered=0 skipped=0
    バックアップ  : ok（2026-09-21 07:58・3時間前） daily ok=7 skipped=0
    リストア訓練  : ★lock-timeout（2026-09-20 08:13・27時間前） waited=0s owner=backup
```

★ が付いていたらその項目が未配線、または失敗している。ラベルは compose を直して `manage.sh apply <app>` で再作成、タスクは表示された `register-*.bat` をダブルクリックで登録する。

見張る2件（ウォッチドッグ・ログオン時の起動）は `lib/ops-common.sh` の **`OPS_SCHEDULED_TASKS`** 1箇所で定義し、`manage.sh status` / `manage.sh preflight` / `backup.sh` の自動再登録がそこから生成される。以前は3箇所が別々に名前を持っていて、**`backup.sh` 側の一覧にバックアップタスク自身とドリルの行が無かった** —— 見張り役の `backup.sh` を起こすタスクが消えると自己修復ごと止まる循環依存になっていた。タスクを増やしたらここへ1行足すこと。

### 直近の実行結果（`docker/logs/last-run/`）

無人で走るもの（`backup` / `backup-external` / `drill` / `prune` / `reload-loop` / `staff-links` / `recover` / `watchdog` など）は、
終了時に成否を1件だけ `docker/logs/last-run/<名前>` へ書く。`status` と `preflight` が毎回これを読んで表示する。

```
status=ok
at=2026-09-21 07:58:12
epoch=1758409092
detail=daily ok=7 skipped=0
```

- **なぜログでは足りなかったか**: 無人タスクの出力は誰も読まない。週次のリストア訓練は
  ロック衝突で2週続けて丸ごと飛んでいたが、`restore-drill.log` に1行残っただけで
  `preflight` は何も言わなかった（当時見ていたのはバックアップ**ファイルの日付**だけで、
  訓練やウォッチドッグの成否は対象外）。
- 書式は Bash（`lib/ops-common.sh` の `ops_write_last_result`）と PowerShell
  （`docker-watchdog.ps1` の `Write-LastRunResult`）の両方から書くため **ASCII 固定**。
- ロック待ちで諦めた回も `status=lock-timeout` として残る。**飛んだ回が記録に残らない**のが
  そもそもの問題だったため。
- **見張る対象と鮮度のしきい値は `lib/ops-common.sh` の `OPS_WATCHED_RESULTS` 1箇所だけ**
  （`名前:日本語ラベル:英語ラベル:これ以上古い成功は異常とみなす時間`）。以前は `status` と
  `preflight` が別々に同じ表を持っていて、しかも preflight 側にはバックアップの行が無く、
  `status=failed` でも preflight は素通りしていた。**無人処理を足したらここに1行足す**。
- `backup-external` だけは「外部コピー先が設定されているときだけ見張る」
  （`ops_watched_result_is_active`）。未設定は異常ではないため。

### 失敗の見える化（デスクトップの警告ファイル）

`last-run` に書くようにしたことで「飛んだ回」は残るようになったが、それが見えるのは
`status` か `preflight` を**叩いた人だけ**で、毎日失敗し続けても画面には何も出ない。
数ヶ月見逃した当のものがまさにこの状態だった。

そこで異常が1件でもある間は、デスクトップに **`TAX-APPS-ALERT.txt`** を置き続ける。

- 中身は `last-run` から毎回作り直す**派生物**。直れば次の自動実行で勝手に消えるので、
  **消し忘れの嘘が残らない**
- 異常の定義は「`status` が `ok` 以外」＝失敗、「最後の成功が古すぎる」＝停止。
  **「一度も記録が無い」では出さない**（導入直後や未使用の項目で鳴り続けるため）
- 内容が前回と変わったときだけ Windows のトースト通知を出す（`lib/notify-failure.ps1`）。
  追加インストールは不要で、失敗しても運用は止めない
- デスクトップの場所は OneDrive へリダイレクトされていることがあるので Windows に訊き、
  結果を `docker/logs/desktop-path` に控える
- `manage.sh alert` で手動でも作り直せる。**Docker に触れず操作ロックも取らない**ので、
  エンジンが落ちている最中でも呼べる。`docker-watchdog.ps1` が終了直前に
  `manage.bat alert` を呼ぶのはこのため ── 「Docker がそもそも上がらなかった」回は、
  bash 側の処理が1つも走らないので、放っておくとウォッチドッグ自身の失敗が誰にも届かない

### 操作ロック（`manage.sh` / `backup.sh` 共通）

`docker compose` の同時実行を防ぐ排他。実体は `lib/ops-common.sh` にあり、両スクリプトが
同じディレクトリ（`%TEMP%/tax-apps-docker-ops.lock`）を使う。

- **取れなかったときは待つ**。当初は「人が手で start / stop している最中」を想定して即
  エラー終了していたが、実際の衝突相手はほぼ常に**同じスケジューラから起きた無人処理**だった。
  PC が深夜に起動していないため `-StartWhenAvailable` の遅延実行で日次バックアップ・週次訓練・
  ウォッチドッグがログオン直後の数分に固まり、負けた側がその回まるごと消えていた
  （ドリルは2週連続、ウォッチドッグの復旧は通算25回）。**2026-10-11 に固定時刻のタスクを
  廃止して駆動元をウォッチドッグ1つにしたので、この衝突の源そのものは無くなっている**
  （待つ仕組みは、手の操作と重なる場合のために残す）。
- **端末から叩いたときは待たない**（`[[ -t 1 ]]` で判定）。人が見ている前で数分黙って
  固まるより、その場で言った方がいい。`TAX_APPS_LOCK_WAIT=<秒>` で上書きできる。
- 持ち主のプロセスが死んでいるロックだけ自動で片付ける。**生きているロックは奪わない** ──
  `clean` は確認プロンプトの入力待ちの間ずっとロックを握るため。

---

## ファイル一覧表

| ファイル | 種別 | 役割 |
|---|---|---|
| `manage.sh` | 本体 (Bash) | 全アプリ統合管理（起動・ビルド・テスト・掃除・preflight） |
| `manage.bat` | 補助 (CMD) | manage.sh の Git Bash ラッパー |
| `start-prod.bat` | ショートカット | 本番モード起動 |
| `stop.bat` | ショートカット | 停止（削除はしない） |
| `status.bat` | ショートカット | 状態確認 |
| `backup.sh` | 本体 (Bash) | バックアップ/リストア本体 |
| `backup-db.bat` | 補助 (CMD) | backup.sh itcm の Git Bash ラッパー（手動の入口） |
| `restore-drill.bat` | 補助 (CMD) | backup.sh drill の Git Bash ラッパー（手動の入口） |
| `restore.bat` | 補助 (CMD) | backup.sh restore の Git Bash ラッパー（アプリ単位のリストア） |
| `restore-new-pc.bat` | 補助 (CMD) | backup.sh newpc の Git Bash ラッパー（新しい PC で全部戻す） |
| `set-backup-usb.bat` | 補助 (CMD) | backup.sh usb の Git Bash ラッパー（外部コピー先を選ぶ） |
| `setup-mcp.sh` | 本体 (Bash) | MCP サーバーのイメージ作成と Claude デスクトップへの登録（マージ・控えつき） |
| `setup-mcp.bat` | 補助 (CMD) | setup-mcp.sh の Git Bash ラッパー（ダブルクリック） |
| `mcp-launch.bat` | 本体 (CMD) | Claude デスクトップに登録する MCP の起動役（Docker を待ってから `docker run`。Git Bash 不要） |
| `mcp-wait-docker.ps1` | 本体 (PS) | mcp-launch.bat から呼ぶ。Docker・イメージ・ネットワークを待って確かめる（stdout へ書かない） |
| `register-backup-task.ps1` | 本体 (PS) | **廃止**。`-Unregister` 専用 |
| `unregister-backup-task.bat` | 補助 (CMD) | 廃止したタスクを既存 PC から削除 |
| `register-restore-drill-task.ps1` | 本体 (PS) | **廃止**。`-Unregister` 専用 |
| `unregister-restore-drill-task.bat` | 補助 (CMD) | 廃止したタスクを既存 PC から削除 |
| `docker-watchdog.ps1` | 本体 (PS) | Docker Desktop daemon 監視/復旧、unhealthy コンテナ再起動 |
| `docker-watchdog.bat` | 補助 (CMD) | 手動実行用ラッパー |
| `register-docker-watchdog-task.ps1` | 本体 (PS) | ウォッチドッグタスク登録 |
| `register-docker-watchdog-task.bat` | 補助 (CMD) | 現在ユーザーへタスク登録（昇格不要） |
| `unregister-docker-watchdog-task.bat` | 補助 (CMD) | 現在ユーザーのタスク削除（昇格不要） |
| `register-startup-task.ps1` | 本体 (PS) | ログオン時の自動起動タスク登録 |
| `register-startup-task.bat` | 補助 (CMD) | 現在ユーザーへタスク登録（昇格不要） |
| `unregister-startup-task.bat` | 補助 (CMD) | 現在ユーザーのタスク削除（昇格不要） |
| `lib/ops-common.sh` | 本体 (Bash) | manage.sh / backup.sh 共通の土台（ログ・操作ロック・直近結果・警告ファイル・掃除） |
| `lib/notify-failure.ps1` | 本体 (PS) | Windows トースト通知（追加インストール不要・失敗しても運用を止めない） |
| `lib/compose-build.sh` | 本体 (Bash) | `PROJECT_ROOT` から `docker compose` を叩く小関数（manage.sh が source） |
| `tests/compose-build.test.sh` | テスト (Bash) | 上の関数のテスト（空白入りのパス）。CI で実行 |

---

## かんたん導入手順

| やりたいこと | 操作 |
|---|---|
| 開発モードで起動 | `manage.bat` をダブルクリック |
| 本番モードで起動 | `start-prod.bat` をダブルクリック |
| 停止 | `stop.bat` をダブルクリック |
| 状態確認 | `status.bat` をダブルクリック |
| 今すぐバックアップを取る | `backup-db.bat` をダブルクリック |
| 廃止した日次バックアップタスクを外す | `unregister-backup-task.bat` をダブルクリック |
| 廃止した週次リストア訓練タスクを外す | `unregister-restore-drill-task.bat` をダブルクリック |
| バックアップが復元できるか今すぐ試す | `restore-drill.bat` をダブルクリック |
| 1アプリだけバックアップから戻す | `restore.bat` をダブルクリック（手順は `docker/RESTORE.md`） |
| 新しい PC で全部戻す | 鍵を置いて USB を挿し、`restore-new-pc.bat` をダブルクリック（`docker/RESTORE.md` 手順 B） |
| 4時間毎の Docker 監視＋無人処理を設定 | `register-docker-watchdog-task.bat` をダブルクリック（昇格不要） |
| 監視タスクを削除 | `unregister-docker-watchdog-task.bat` をダブルクリック（昇格不要） |
| テストを走らせる | `manage.bat test`（稼働中のコンテナの中で実行） |
| バックアップを別ドライブ／NAS にも置く | USB を挿して `set-backup-usb.bat` をダブルクリック → ドライブを番号で選ぶ |
| 外部コピー先を変える／やめる | `set-backup-usb.bat` で選び直す／`manage.bat usb --off` |
| デスクトップの警告を消したい | 原因を直す。次の自動実行で消える（手動なら `manage.bat alert`） |

---

## 関連ドキュメント

- 親ディレクトリ [`docker/README.md`](../README.md) — 全体ガイド（アーキテクチャ、トラブルシューティング、リファレンス）
- リポジトリ root [`CLAUDE.md`](../../CLAUDE.md) — コーディング規約・重要制約
- [`CLAUDE.md`](CLAUDE.md)（このフォルダ） — build / apply / start とモード、manage.sh / backup.sh、テスト、自動起動・自動復旧の「なぜ」
