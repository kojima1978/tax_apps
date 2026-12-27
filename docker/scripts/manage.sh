#!/usr/bin/env bash
# ============================================
# Tax Apps 個別コンテナ管理スクリプト
# ============================================
#
# Usage:
#   ./manage.sh start              全アプリを起動（ネットワーク自動作成）
#   ./manage.sh start --prod       全アプリを本番モードで起動
#   ./manage.sh recover            落ちているアプリのみ起動し直す（ウォッチドッグ用）
#   ./manage.sh stop               全アプリを停止
#   ./manage.sh restart <app>      指定アプリのみ再起動
#   ./manage.sh status             全アプリの状態表示
#   ./manage.sh logs <app>         指定アプリのログ表示
#   ./manage.sh build <app>        指定アプリを再ビルドして起動（稼働中のモードを踏襲）
#   ./manage.sh build --stale      ソースより古いイメージで動いているアプリを全部作り直す
#   ./manage.sh apply [app]        compose の変更をコンテナへ反映（再ビルドなし）
#   ./manage.sh watch <app>        ソース変更をコンテナへ同期（フォアグラウンド）
#   ./manage.sh down               全アプリを停止してコンテナ削除
#   ./manage.sh backup             全データベース・データをバックアップ
#   ./manage.sh restore [app|--all] [backup] [--yes]  アプリ単位でリストア（docker/RESTORE.md）
#   ./manage.sh newpc              新しい PC でバックアップから全部を戻す（restore-new-pc.bat）
#   ./manage.sh usb                バックアップの外部コピー先（USB など）を選ぶ（set-backup-usb.bat）
#   ./manage.sh verify <backup>    バックアップの復号とハッシュ照合
#   ./manage.sh drill [backup]     リストア訓練（使い捨てDBへ復元して検証）
#   ./manage.sh due                期限切れの無人処理だけ実行（ウォッチドッグ用）
#   ./manage.sh clean              コンテナ・イメージのクリーンアップ
#   ./manage.sh clean-cache        Docker Build Cache の削除（確認つき）
#   ./manage.sh prune              無人向けの掃除（確認なし・ボリュームは触らない）
#   ./manage.sh test [app]         稼働中のコンテナの中でテストを実行
#   ./manage.sh alert              デスクトップの警告ファイルを作り直す
#   ./manage.sh loop-check         リロードループの検知（ウォッチドッグ用）
#   ./manage.sh link-check         社員台帳の連携の失敗の検知（ウォッチドッグ用）
#   ./manage.sh preflight          起動前チェック
#   ./manage.sh collation [app] [--yes]  DB の照合順序を C へ移す（docker/COLLATION-MIGRATION.md）
#
# ============================================

set -euo pipefail

bootstrap_path() {
  case ":$PATH:" in
    *":/usr/bin:"*) ;;
    *) PATH="/usr/local/bin:/usr/bin:/bin:$PATH" ;;
  esac

  local docker_bin="/c/Program Files/Docker/Docker/resources/bin"
  if [[ -d "$docker_bin" ]]; then
    case ":$PATH:" in
      *":$docker_bin:"*) ;;
      *) PATH="$PATH:$docker_bin" ;;
    esac
  fi
}

bootstrap_path

# プロジェクトルート（docker/ の親ディレクトリ）
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

# ログ出力・操作ロック・直近結果の記録は backup.sh と共有する。
# 片方だけ直すと静かにズレる（実際、ロックの挙動がズレていたせいで
# 週次のリストア訓練が2週間まるごと飛んでいた）ので実体は1箇所に置く。
if [[ ! -f "$SCRIPT_DIR/lib/ops-common.sh" ]]; then
  echo "[ERROR] lib/ops-common.sh が見つかりません: $SCRIPT_DIR/lib/ops-common.sh" >&2
  exit 1
fi
# shellcheck source=lib/ops-common.sh
source "$SCRIPT_DIR/lib/ops-common.sh"
source "$SCRIPT_DIR/lib/compose-build.sh"

# 「意図的に停止した」ことを示すマーカー。stop / down で作成し、start で消す。
#
# ウォッチドッグは停止中のコンテナを見つけると起動し直すが、それだけだと
# stop.bat を押した直後に勝手に起動され、停止操作そのものが成立しなくなる。
# 「落ちている」と「落とした」はコンテナの状態だけでは区別できないので、
# 停止操作の側から明示的に印を残す。
STOP_MARKER="$PROJECT_ROOT/docker/logs/tax-apps-stopped-intentionally"

# 直近の start が dev / prod どちらだったかを記録する。
# アプリ別の記録（下記 APP_MODE_DIR）が無い場合のフォールバックとしてのみ使う。
MODE_STATE="$PROJECT_ROOT/docker/logs/tax-apps-last-start-mode"

# アプリ別のモード記録（1アプリ1ファイル、中身は dev / prod）。
#
# 全体モード1つでは足りない。このリポジトリは実際には混在で動いていて、
# 一部のアプリだけ `cd apps/x && docker compose -f ... -f ...prod.yml up` で
# 個別に本番起動されている。全体モードだけで recover すると、落ちた本番アプリを
# dev サーバとして作り直す（あるいはその逆をやる）ことになる。
#
# 記録は start 任せにしない。上記のとおり manage.sh を通らない起動があるため、
# 「動いている今のうちに」実際の状態から採取する（snapshot_app_modes）。
# 出所は推測ではなく docker compose 自身が付けるラベル
# com.docker.compose.project.config_files で、起動に使った -f の一覧そのもの。
APP_MODE_DIR="$PROJECT_ROOT/docker/logs/app-modes"

# 外部ネットワーク名
NETWORK_NAME="tax-apps-network"

# Windows スケジュールタスク名（各 register-*.ps1 の既定値と一致させること）
#
# この2つが自動起動の全経路。ウォッチドッグが「落ちたら直す」係、スタートアップが
# 「ログオン時に上げる」係で、片方欠けても症状は同じ（起動しない）ので必ず対で見る。

# task_exists() は lib/ops-common.sh にある（MSYS の引数変換対策込み）。

# ------------------------------------
# アプリ一覧（起動順序を考慮）
# DB依存アプリを先に、gateway は最後（upstream DNS解決のため）
# ------------------------------------
APPS=(
  "apps/inheritance-case-management"
  "apps/bank-analyzer"
  "apps/medical-stock-valuation"
  "apps/insurance-app"
  "apps/private-banking"
  "apps/inheritance-tax-app"
  "apps/gift-tax-simulator"
  "apps/inheritance-tax-docs"
  "apps/power-of-attorney"
  "apps/will-drafting"
  "apps/retirement-tax-calc"
  "apps/depreciation-calc"
  "apps/asset-valuation"
  "apps/stock-valuation-form"
  "apps/capital-gains-calc"
  "apps/inheritance-tax-form"
  "apps/staff-directory"
  "docker/gateway"
)

# データボリューム一覧（clean の Step 2 で削除する対象）
#
# 手書きなので実体からズレることがある。以前は実在しないボリュームが残り、
# 逆に insurance-app と inheritance-tax-docs の
# SQLite ボリュームは載っていなかった ── つまり「全データを削除します」と
# 表示しながら2アプリ分だけ残していた。
# preflight のチェック14が、この配列と実際のボリュームの差を毎回突き合わせる。
VOLUMES=(
  "inheritance-case-management_postgres_data"
  "bank-analyzer-postgres"
  "medical-stock-valuation-data"
  "insurance-app-data"
  "inheritance-tax-docs-data"
  "power-of-attorney-data"
  "will-drafting-data"
  "private-banking_private_banking_postgres"
  "stock-valuation-form-postgres"
  "staff-directory-data"
)

# compose 側で `external: true` にしているボリューム。compose は external を
# 作らないので、無い PC（新しい PC・Django 版を使っていなかった PC）では
# ensure_network がここから作る。作るだけで、既にあるものには触らない。
EXTERNAL_VOLUMES=(
  "bank-analyzer-postgres"
  "medical-stock-valuation-data"
)

# manage.sh の管理外として、意図的に APPS へ載せていない apps/ 直下のディレクトリ。
#
# preflight のチェック15は「APPS への載せ忘れ」を拾うためのものなので、
# 意図的な除外が混ざっていると WARN が常時1件出たままになり、本当の
# 載せ忘れが起きても区別がつかなくなる。除外する理由はここに書くこと。
UNMANAGED_APPS=(
  # MCP サーバー。常駐しない ── MCP クライアント（Claude Desktop など）が
  # 必要なときだけ docker run で起動し、終われば消える。compose のサービスには
  # profiles: ["mcp"] が付いているので start / recover に載せても何も起動しない
  # （載せると status が「落ちている」と言い続けることになる）。
  # テストだけは TEST_TARGETS の run@ 形式で使い捨てコンテナから回る。
  "mcp-server"
)

is_unmanaged_app() {
  local name="$1" entry
  for entry in "${UNMANAGED_APPS[@]}"; do
    [[ "$name" == "$entry" ]] && return 0
  done
  return 1
}

# データではないボリューム（バックアップ対象にもしないし、上の一覧にも入れない）。
# preflight のチェック14で「バックアップ漏れ」と誤検知しないための除外。
NON_DATA_VOLUMES=(
  # Next.js の .next ビルドキャッシュ。消えても再ビルドで戻る。
  "private-banking_private_banking_next"
)

# ------------------------------------
# .env で PostgreSQL のパスワードを持つアプリ
#
# 本番起動時に、開発用の既定値のままなら一意のパスワードを生成して .env に書き戻し、
# 既存の DB ボリュームのロールにも ALTER ROLE で反映する（環境変数だけでは
# 作成済みのロールのパスワードは変わらないため）。
#
# 形式: アプリ名:postgresのサービス名:既定DB名:パスワード接頭辞:開発用の既定パスワード[:キー名[:DBユーザー名]]
#
# 6番目・7番目は省略可。省略すると .env の POSTGRES_PASSWORD / POSTGRES_USER を見る。
# Django のように .env のキー名が違う（DB_PASSWORD）アプリや、ユーザー名を compose に
# 直接書いていて .env に無いアプリのために開けてある。
# ------------------------------------
POSTGRES_APPS=(
  "private-banking:private-banking-postgres:private_banking:pb:pb_dev_password"
  "stock-valuation-form:svf-postgres:stock_valuation:svf:svf_dev_password"
  "bank-analyzer:bank-analyzer-db:bank_analyzer:ba:ba_dev_password:POSTGRES_PASSWORD:bankuser"
)

# ------------------------------------
# 本番起動の前に .env へ用意しておく生成シークレット（DBのパスワード以外）
#
# 各アプリの entrypoint は、開発用の既定値のまま本番で起動されるのを拒否する。
# 弾かれた側は restart を繰り返すだけで画面には何も出ないので、起動の前に
# ここで一意の値を作って .env へ書き戻す。DB のパスワードは既存ロールへの
# ALTER ROLE も要るため POSTGRES_APPS 側で面倒を見る。
#
# 形式: アプリ名:キー名:接頭辞:開発用の既定値
#
# いまは該当なしで空。唯一の登録だった Django 版 bank-analyzer の
# DJANGO_SECRET_KEY が、React 版への切替（段階7）で要らなくなった
# （React 版が持つのは DB のパスワードだけなので POSTGRES_APPS 側で足りる）。
# 開発用の既定値のままの本番起動を拒否するアプリを足したら、ここに1行。
# ------------------------------------
PROD_SECRETS=(
)

# ------------------------------------
# テストを持っているアプリ
#
# 「ローカルを汚さない」ため、テストは稼働中のコンテナの中で走らせる。
# 手元に node_modules を作らずに済む唯一の経路がこれ。
#
# テストはあるのに実行する手順がどこにも無く、CI も無かったので、
# 書かれたテストが一度も回らないまま放置されうる状態だった。
#
# 形式: アプリ名:コンテナ名:実行するコマンド
#
# コンテナ名を `run@<サービス名>` と書くと、稼働中のコンテナを探す代わりに
# compose の使い捨てコンテナ（docker compose run --rm）で回す。常駐しない
# アプリ（MCP サーバー）にはこれしか経路が無い ── 「コンテナが動いていないので
# 飛ばしました」が毎回出るだけの登録は、登録していないのと変わらない。
#
# 型検査もここから走る。各アプリの `test` が `npm run typecheck && vitest run`
# の形になっていて、vitest は型を見ないのでこれが唯一の経路 ── dev モードは
# `next build` / `vite build` を通らないため、型エラーは誰にも届かないまま master に入る。
# 実際に private-banking の typecheck は EACCES で落ちたまま何ヶ月も気づかれなかった。
#
# preflight のチェック16が、この一覧と package.json の test / typecheck スクリプトを
# 毎回突き合わせる（テストや型検査を足したのに載せ忘れると、そこで出る）。
# ------------------------------------
TEST_TARGETS=(
  "mcp-server:run@mcp-server-test:npm test"
  "inheritance-tax-form:inheritance-tax-form:npm test"
  "stock-valuation-form:stock-valuation-form:npm test"
  "inheritance-case-management:itcm-frontend:npm test"
  # 本番モードで動かすので、dev ステージの使い捨てサービスで回す
  # （本番イメージに vitest は無い）
  "bank-analyzer:run@bank-analyzer-test:npm test"
  "insurance-app:run@insurance-app-test:npm test"
  "inheritance-tax-app:run@inheritance-tax-app-test:npm test"
  "private-banking:run@private-banking-test:npm test"
  "retirement-tax-calc:run@retirement-tax-calc-test:npm test"
  # dev で動いているが、稼働中のイメージを作り直さずに済み、本番へ切り替えても
  # 経路が変わらないよう、こちらも使い捨てサービスで回す
  "asset-valuation:run@asset-valuation-test:npm test"
  "capital-gains-calc:run@capital-gains-calc-test:npm test"
  "gift-tax-simulator:run@gift-tax-simulator-test:npm test"
  "inheritance-tax-docs:run@inheritance-tax-docs-test:npm test"
  "power-of-attorney:run@power-of-attorney-test:npm test"
  "will-drafting:run@will-drafting-test:npm test"
  "staff-directory:run@staff-directory-test:npm test"
)

# アプリの package.json。itcm（web/）や portal（app/）のように
# apps/<app>/ の1つ下にあるものも拾う。見つからなければ 1 を返す。
app_package_json() {
  local app="$1" candidate
  for candidate in "$PROJECT_ROOT/apps/$app/package.json" "$PROJECT_ROOT/apps/$app"/*/package.json; do
    if [[ -f "$candidate" ]]; then
      printf '%s
' "$candidate"
      return 0
    fi
  done
  return 1
}

test_target_entry() {
  local name="$1" entry
  for entry in "${TEST_TARGETS[@]}"; do
    if [[ "${entry%%:*}" == "$name" ]]; then
      printf '%s\n' "$entry"
      return 0
    fi
  done
  return 1
}

# アプリ名から POSTGRES_APPS の行を引く。見つからなければ 1 を返す。
postgres_app_entry() {
  local name="$1" entry
  for entry in "${POSTGRES_APPS[@]}"; do
    if [[ "${entry%%:*}" == "$name" ]]; then
      printf '%s\n' "$entry"
      return 0
    fi
  done
  return 1
}
check_dependencies() {
  if ! command -v docker >/dev/null 2>&1; then
    err "docker がインストールされていません。"
    exit 1
  fi
  if ! docker compose version >/dev/null 2>&1; then
    err "docker compose が利用できません。"
    exit 1
  fi
}

# ------------------------------------
# ユーティリティ
# ------------------------------------
# warn / err / ok と操作ロックは lib/ops-common.sh にある。
log() { printf '%s[manage]%s %s\n' "$OPS_C_INFO" "$OPS_C_OFF" "$*"; }

set_stop_marker() {
  local reason="$1"
  mkdir -p "$(dirname "$STOP_MARKER")"
  {
    echo "reason=$reason"
    echo "stopped_at=$(date -Is 2>/dev/null || date)"
  } > "$STOP_MARKER"
}

clear_stop_marker() {
  rm -f "$STOP_MARKER"
}

write_start_mode() {
  local mode="$1"
  mkdir -p "$(dirname "$MODE_STATE")"
  printf '%s\n' "$mode" > "$MODE_STATE"
}

read_start_mode() {
  local mode=""
  [[ -f "$MODE_STATE" ]] && mode=$(tr -d '\r\n' < "$MODE_STATE")
  case "$mode" in
    prod|dev) printf '%s\n' "$mode" ;;
    # 記録が無い場合は dev 扱い。prod のアプリを勝手に dev で作り直すより、
    # 何もせず status に出す方が安全なので recover 側で未記録を検出する。
    *) printf '%s\n' "unknown" ;;
  esac
}

# 稼働中コンテナから、そのアプリが今どのモードで動いているかを読む。
# 停止中や判定不能なら空文字（呼び出し側が記録済みの値へフォールバックする）。
detect_app_mode() {
  local dir="$1"
  local cname config_files

  cname=$(docker compose -f "$dir/docker-compose.yml" ps --status running \
            --format '{{.Name}}' 2>/dev/null | head -1)
  [[ -z "$cname" ]] && return 0

  config_files=$(docker inspect \
    -f '{{index .Config.Labels "com.docker.compose.project.config_files"}}' \
    "$cname" 2>/dev/null)
  [[ -z "$config_files" ]] && return 0

  case "$config_files" in
    *docker-compose.prod.yml*) printf 'prod\n' ;;
    *) printf 'dev\n' ;;
  esac
}

# そのアプリを起動するときの `-f` の並びを COMPOSE_FILES に組む。
#
# prod のアプリを base だけで作り直すと dev サーバに化ける。この1点を
# 各コマンドで手書きしていると必ずどれかが取りこぼすので（実際 build が
# 取りこぼしていて、本番稼働中の8アプリに build を掛けると黙って dev に
# 落ちる状態だった）、モード→ファイル列の変換はここだけに置く。
COMPOSE_FILES=()
compose_files_for_app() {
  local dir="$1" mode="$2"
  COMPOSE_FILES=(-f "$dir/docker-compose.yml")
  if [[ "$mode" == "prod" && -f "$dir/docker-compose.prod.yml" ]]; then
    COMPOSE_FILES+=(-f "$dir/docker-compose.prod.yml")
  fi
}

app_mode_file() {
  printf '%s/%s\n' "$APP_MODE_DIR" "$(basename "$1")"
}

read_app_mode() {
  local f; f=$(app_mode_file "$1")
  local mode=""
  [[ -f "$f" ]] && mode=$(tr -d '\r\n' < "$f")
  case "$mode" in
    prod|dev) printf '%s\n' "$mode" ;;
    *) return 0 ;;
  esac
}

# そのアプリの「今のモード」。動いているならラベルが最も確か（manage.sh を
# 通らない起動があるため）で、落ちているなら記録に頼る。どちらも無ければ空。
effective_app_mode() {
  local dir="$1" mode
  mode=$(detect_app_mode "$dir")
  [[ -z "$mode" ]] && mode=$(read_app_mode "$dir")
  printf '%s\n' "$mode"
}

# ------------------------------------
# 作り直し忘れの検知（動いているイメージがソースより古い）
# ------------------------------------
# ソースを直しても、イメージへ焼き込むアプリは build するまで前の版で動き続け、
# 画面にもログにも何も出ない。dev のテストもコンテナの中の古い版を回して「成功」する。
# 2026-11-07、共有の台帳モジュール（shared/）を8アプリへ配ったのに作り直したのは
# 1アプリだけで、残り7アプリは前の版のまま動いていた ── 気づく経路が
# 「覚えていること」しか無かったので、稼働中のイメージとソースを突き合わせる。
#
# 判定は2段:
#   記録あり（build のたびに docker/logs/app-builds/<app> へ、そのときのイメージID と
#     ソース各ファイルの内容ハッシュを残す）でイメージも同じ → 内容で比べる。
#     更新日時だけ変わったファイル（チェックアウトなど）では騒がない
#   記録なし・イメージが入れ替わっている → 更新日時がイメージの作成より新しいファイルで
#     判定し、1件も無ければ今の状態を基準として記録する
# 見ないもの: bind mount で上書きしているパス（作り直さなくても効く）、文書・compose・.env
#   （compose の変更は apply の担当）。prod ではテストのファイルも見ない（本番イメージには
#   要らず、prod のテストは <app>-test が毎回ビルドし直して回る）
APP_BUILD_DIR="$PROJECT_ROOT/docker/logs/app-builds"

# 稼働中のコンテナのうち compose がビルドしたイメージを使うもの（postgres などの pull 物は除く）。
# 出力は「コンテナID イメージID」。COMPOSE_FILES を先に決めてから呼ぶこと。
_app_built_containers() {
  local cid img proj
  while read -r cid; do
    [[ -z "$cid" ]] && continue
    img=$(docker inspect -f '{{.Image}}' "$cid" 2>/dev/null) || continue
    # containerd のイメージストアでは、コンテナが持つイメージID を image inspect で
    # 引けないことがある（asset-valuation で実測）。そのときは起動時のイメージ名で引き直す
    if ! docker image inspect "$img" >/dev/null 2>&1; then
      img=$(docker inspect -f '{{.Config.Image}}' "$cid" 2>/dev/null) || continue
      img=$(docker image inspect -f '{{.ID}}' "$img" 2>/dev/null) || continue
    fi
    proj=$(docker image inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$img" 2>/dev/null || true)
    [[ -n "$proj" && "$proj" != "<no value>" ]] && printf '%s %s\n' "$cid" "$img"
  done < <(docker compose "${COMPOSE_FILES[@]}" ps -q --status running 2>/dev/null)
  return 0
}

# コンテナの bind mount のうちアプリの中を指すものを、アプリ相対のパスで出す。
# Docker Desktop は C:\Users\… と /run/desktop/mnt/host/c/Users/… の2通りで返す（実測）。
_container_bind_paths() {
  local cid="$1" dir="$2" src norm
  local base="${dir,,}/"
  while IFS= read -r src; do
    [[ -z "$src" ]] && continue
    norm=${src//\\//}
    norm=${norm#/run/desktop/mnt/host}
    [[ "$norm" =~ ^([A-Za-z]):(.*)$ ]] && norm="/${BASH_REMATCH[1],,}${BASH_REMATCH[2]}"
    [[ "${norm,,}" == "$base"* ]] && printf '%s\n' "${norm:${#base}}"
  done < <(docker inspect -f '{{range .Mounts}}{{if eq .Type "bind"}}{{println .Source}}{{end}}{{end}}' "$cid" 2>/dev/null)
  return 0
}

# イメージに入るソースを「内容ハッシュ リポジトリ相対パス」で1行ずつ（C ロケールの昇順）。
# 残りの引数はアプリ相対の除外パス（bind mount）。未追跡でも .gitignore に無いものは含める。
_app_source_hashes() {
  local dir="$1" mode="$2"; shift 2
  local rel="${dir#"$PROJECT_ROOT/"}"
  local -a files=()
  local f sub ex skip
  while IFS= read -r f; do
    [[ -f "$PROJECT_ROOT/$f" ]] || continue   # 追跡中だが作業ツリーで消したもの
    sub=${f#"$rel/"}
    case "/$sub" in
      *.md|*/docs/*|*/docker-compose*.yml|*/.env|*/.env.*|*/.gitignore) continue ;;
    esac
    if [[ "$mode" == "prod" ]]; then
      case "/$sub" in
        *.test.*|*.spec.*|*/__tests__/*|*/vitest.config.*) continue ;;
      esac
    fi
    skip=0
    for ex in "$@"; do
      [[ "$sub" == "$ex" || "$sub" == "$ex/"* ]] && { skip=1; break; }
    done
    [[ $skip -eq 0 ]] && files+=("$f")
  done < <(git -C "$PROJECT_ROOT" -c core.quotepath=false ls-files -co --exclude-standard -- "$rel" 2>/dev/null)
  # 共有の Dockerfile（7アプリ）はアプリの外にあるので名指しで足す
  if grep -qs 'Dockerfile.vite-static' "$dir"/docker-compose*.yml; then
    files+=("docker/Dockerfile.vite-static")
  fi
  [[ ${#files[@]} -eq 0 ]] && return 0
  paste -d' ' \
    <(printf '%s\n' "${files[@]}" | git -C "$PROJECT_ROOT" hash-object --stdin-paths) \
    <(printf '%s\n' "${files[@]}") | LC_ALL=C sort -k2
}

# 今の稼働中イメージとソースの組。APP_BUILD_IMAGES（イメージID をカンマ区切り）と
# APP_BUILD_HASHES（_app_source_hashes の出力）に入れる。動いていなければ両方空。
_app_build_state() {
  local dir="$1" mode="$2"
  APP_BUILD_IMAGES=""; APP_BUILD_HASHES=""
  compose_files_for_app "$dir" "$mode"
  local pairs; pairs=$(_app_built_containers)
  [[ -z "$pairs" ]] && return 0
  APP_BUILD_IMAGES=$(awk '{print $2}' <<< "$pairs" | LC_ALL=C sort -u | paste -sd, -)
  local -a excludes=()
  local cid _img p
  while read -r cid _img; do
    while IFS= read -r p; do excludes+=("$p"); done < <(_container_bind_paths "$cid" "$dir")
  done <<< "$pairs"
  APP_BUILD_HASHES=$(_app_source_hashes "$dir" "$mode" "${excludes[@]}")
}

_write_build_record() {
  local dir="$1"
  mkdir -p "$APP_BUILD_DIR"
  { printf 'images %s\n' "$APP_BUILD_IMAGES"; [[ -n "$APP_BUILD_HASHES" ]] && printf '%s\n' "$APP_BUILD_HASHES"; } \
    > "$APP_BUILD_DIR/$(basename "$dir")"
}

# build の直後に呼ぶ。記録に失敗してもビルドの成否は変えない（次の判定が更新日時へ落ちるだけ）。
app_record_build() {
  local dir="$1" mode="$2"
  command -v git >/dev/null 2>&1 || return 0
  _app_build_state "$dir" "$mode" || return 0
  [[ -z "$APP_BUILD_IMAGES" ]] && return 0
  _write_build_record "$dir" 2>/dev/null || true
  return 0
}

# 結果は APP_STALE_REASON（空なら最新）と APP_STALE_FILES（変わったファイルの例、改行区切り）。
# 動いていないアプリ・ビルドするイメージを持たないアプリは常に空。
app_build_staleness() {
  local dir="$1" mode="$2"
  APP_STALE_REASON=""; APP_STALE_FILES=""
  command -v git >/dev/null 2>&1 || return 0
  [[ -z "$mode" ]] && mode="dev"
  _app_build_state "$dir" "$mode"
  [[ -z "$APP_BUILD_IMAGES" ]] && return 0

  local record="$APP_BUILD_DIR/$(basename "$dir")" changed=""
  if [[ -f "$record" && "$(head -n1 "$record")" == "images $APP_BUILD_IMAGES" ]]; then
    changed=$(LC_ALL=C comm -3 <(tail -n +2 "$record" | LC_ALL=C sort) <(printf '%s\n' "$APP_BUILD_HASHES" | grep . | LC_ALL=C sort) \
      | sed 's/^\t//' | cut -d' ' -f2- | LC_ALL=C sort -u)
    [[ -z "$changed" ]] && return 0
    APP_STALE_REASON="ビルドした後に変わったファイル $(grep -c . <<< "$changed") 件"
  else
    # 記録が無い（または手で compose build された）ので、イメージの作成時刻と比べる。
    # イメージが複数あるときは一番古いものを基準にする
    local img created oldest="" t
    for img in ${APP_BUILD_IMAGES//,/ }; do
      created=$(docker image inspect -f '{{.Created}}' "$img" 2>/dev/null) || continue
      t=$(date -d "$created" +%s 2>/dev/null) || continue
      [[ -z "$oldest" || "$t" -lt "$oldest" ]] && oldest=$t
    done
    [[ -z "$oldest" ]] && return 0
    if [[ -n "$APP_BUILD_HASHES" ]]; then
      changed=$(cut -d' ' -f2- <<< "$APP_BUILD_HASHES" \
        | (cd "$PROJECT_ROOT" && xargs -d '\n' stat -c '%Y %n' 2>/dev/null) \
        | awk -v t="$oldest" '$1 > t { sub(/^[0-9]+ /, ""); print }' | LC_ALL=C sort)
    fi
    if [[ -z "$changed" ]]; then
      _write_build_record "$dir" 2>/dev/null || true   # 今の状態を基準にする
      return 0
    fi
    APP_STALE_REASON="イメージ（$(date -d "@$oldest" '+%Y-%m-%d %H:%M')）より後に更新されたファイル $(grep -c . <<< "$changed") 件"
  fi
  APP_STALE_FILES=$(head -n 3 <<< "$changed")
}

# 全アプリ分を調べて STALE_APPS（名前）と STALE_MODES（同じ並びのモード）に入れ、
# 内訳を表示する。表示の行頭は $1（status と preflight で字下げを揃えるため）。
collect_stale_apps() {
  local indent="${1:-  }"
  STALE_APPS=(); STALE_MODES=()
  local app dir name mode f
  for app in "${APPS[@]}"; do
    dir="$PROJECT_ROOT/$app"
    [[ -f "$dir/docker-compose.yml" ]] || continue
    name=$(basename "$app")
    mode=$(effective_app_mode "$dir")
    app_build_staleness "$dir" "$mode"
    [[ -z "$APP_STALE_REASON" ]] && continue
    STALE_APPS+=("$name"); STALE_MODES+=("${mode:-dev}")
    echo "${indent}$name（${mode:-dev}）: $APP_STALE_REASON"
    while IFS= read -r f; do
      [[ -n "$f" ]] && echo "${indent}  - $f"
    done <<< "$APP_STALE_FILES"
  done
}

_snapshot_one_mode() {
  local dir="$1" _name="$2"
  local mode; mode=$(detect_app_mode "$dir")
  [[ -z "$mode" ]] && return 0
  mkdir -p "$APP_MODE_DIR"
  printf '%s\n' "$mode" > "$(app_mode_file "$dir")"
}

# 稼働中のアプリのモードを記録しておく。落ちてからでは調べようがないので、
# 元気なうちに採取するのが要点。status / recover の両方から毎回呼ぶ。
snapshot_app_modes() {
  for_each_app _snapshot_one_mode
}

print_banner() {
  echo ""
  echo "========================================"
  echo "  $*"
  echo "========================================"
  echo ""
}

ensure_network() {
  if ! docker network inspect "$NETWORK_NAME" >/dev/null 2>&1; then
    log "ネットワーク $NETWORK_NAME を作成..."
    docker network create "$NETWORK_NAME"
  fi
  local volume
  for volume in "${EXTERNAL_VOLUMES[@]}"; do
    if ! docker volume inspect "$volume" >/dev/null 2>&1; then
      log "ボリューム $volume を作成..."
      docker volume create "$volume" >/dev/null
    fi
  done
}

preflight_quick() {
  if ! docker info >/dev/null 2>&1; then
    err "Docker Desktop is not running"
    echo "  Please start Docker Desktop and try again."
    return 1
  fi

  if ! docker compose version >/dev/null 2>&1; then
    err "docker compose command not available"
    echo "  Please install Docker Compose V2."
    return 1
  fi
}

resolve_app_dir() {
  local name="$1"
  local matches=()
  for app in "${APPS[@]}"; do
    if [[ "$app" == *"$name"* ]]; then
      matches+=("$app")
    fi
  done
  if [[ ${#matches[@]} -eq 0 ]]; then
    err "アプリが見つかりません: $name"
    err "利用可能: $(printf '%s ' "${APPS[@]}" | sed 's|docker/||g; s|apps/||g')"
    return 1
  elif [[ ${#matches[@]} -gt 1 ]]; then
    # 完全一致があればそれを使う
    for app in "${matches[@]}"; do
      if [[ "$(basename "$app")" == "$name" ]]; then
        echo "$PROJECT_ROOT/$app"
        return 0
      fi
    done
    warn "複数のアプリが一致しました:"
    for app in "${matches[@]}"; do
      echo "  $(basename "$app")" >&2
    done
    err "より具体的な名前を指定してください"
    return 1
  fi
  echo "$PROJECT_ROOT/${matches[0]}"
  return 0
}

# require_app_arg <command_name> <app_name>
# resolve_app_dir でアプリを特定し RESOLVED_DIR を設定する。
# ネットワークの用意はしない（ensure_network は各コマンド側で呼ぶ）。
require_app_arg() {
  local _cmd_name="$1"
  local app_name="${2:?アプリ名を指定してください}"
  RESOLVED_DIR=$(resolve_app_dir "$app_name")
}

PROD_SKIP_APPS=()

is_prod_skip() {
  local name="$1"
  for skip_app in "${PROD_SKIP_APPS[@]}"; do
    [[ "$name" == "$skip_app" ]] && return 0
  done
  return 1
}

# for_each_app <callback> [args...]
# 全APPSを順方向で反復し、callback(app_dir, app_name, args...) を呼ぶ
for_each_app() {
  local callback="$1"; shift
  for app in "${APPS[@]}"; do
    local dir="$PROJECT_ROOT/$app"
    local name; name=$(basename "$app")
    if [[ -f "$dir/docker-compose.yml" ]]; then
      "$callback" "$dir" "$name" "$@"
    fi
  done
}

# for_each_app_reverse <callback> [args...]
# 全APPSを逆順で反復
for_each_app_reverse() {
  local callback="$1"; shift
  for (( i=${#APPS[@]}-1; i>=0; i-- )); do
    local app="${APPS[$i]}"
    local dir="$PROJECT_ROOT/$app"
    local name; name=$(basename "$app")
    if [[ -f "$dir/docker-compose.yml" ]]; then
      "$callback" "$dir" "$name" "$@"
    fi
  done
}

read_env_value() {
  local env_file="$1" key="$2"
  sed -n "s/^${key}=//p" "$env_file" | tail -1 | tr -d '\r'
}

set_env_value() {
  local env_file="$1" key="$2" value="$3"
  local tmp_file="${env_file}.tmp.$$"

  awk -v key="$key" -v value="$value" '
    BEGIN { updated = 0 }
    index($0, key "=") == 1 {
      print key "=" value
      updated = 1
      next
    }
    { print }
    END {
      if (!updated) {
        print key "=" value
      }
    }
  ' "$env_file" > "$tmp_file"
  mv "$tmp_file" "$env_file"
}

ensure_env_file() {
  local name="$1" dir="$2"
  local env_file="$dir/.env"
  local example_file="$dir/.env.example"

  [[ -f "$env_file" ]] && return 0
  if [[ ! -f "$example_file" ]]; then
    err "$name: .env and .env.example are missing"
    return 1
  fi
  cp "$example_file" "$env_file"
  log "  .env を作成しました: $name"
}

# .env の <key> が開発用の既定値のままなら、一意の値を生成して書き戻す。
# 本番の entrypoint は既定値を弾くので、ここを通さずに本番で起動すると
# restart ループになる（画面には何も出ない）。
ensure_generated_secret() {
  local name="$1" env_file="$2" key="$3" prefix="$4" dev_value="$5"
  local value generated

  value=$(read_env_value "$env_file" "$key")
  if [[ -n "$value" && "$value" != "change-me" && "$value" != "$dev_value" && ${#value} -ge 24 ]]; then
    return 0
  fi

  generated="${prefix}_$(od -An -N24 -tx1 /dev/urandom | tr -d '[:space:]')"
  if [[ ${#generated} -lt 40 ]]; then
    err "$name: failed to generate a production value for $key"
    return 1
  fi
  set_env_value "$env_file" "$key" "$generated"
  chmod 600 "$env_file" 2>/dev/null || true
  ok "$name: generated a unique production value for $key"
}

# PROD_SECRETS に載っているキーを .env へ用意する。載っていなければ何もしない。
ensure_prod_secrets() {
  local name="$1" dir="$2"
  local entry s_app s_key s_prefix s_dev

  for entry in "${PROD_SECRETS[@]}"; do
    IFS=':' read -r s_app s_key s_prefix s_dev <<< "$entry"
    [[ "$s_app" == "$name" ]] || continue
    ensure_env_file "$name" "$dir" || return 1
    ensure_generated_secret "$name" "$dir/.env" "$s_key" "$s_prefix" "$s_dev" || return 1
  done
}

# POSTGRES_APPS に載っているアプリなら、本番起動の前にパスワードを用意して
# 既存ロールへ反映する。載っていなければ何もしない。
ensure_postgres_production_env() {
  local name="$1" dir="$2"
  local entry container default_db prefix dev_password password_key fixed_user
  local env_file="$dir/.env"
  local password db_user db_name escaped_password

  entry=$(postgres_app_entry "$name") || return 0
  IFS=':' read -r _ container default_db prefix dev_password password_key fixed_user <<< "$entry"
  password_key="${password_key:-POSTGRES_PASSWORD}"

  ensure_env_file "$name" "$dir" || return 1
  ensure_generated_secret "$name" "$env_file" "$password_key" "$prefix" "$dev_password" || return 1
  password=$(read_env_value "$env_file" "$password_key")

  # ユーザー名を compose に直接書いているアプリは .env に無いので設定側から取る。
  if [[ -n "$fixed_user" ]]; then
    db_user="$fixed_user"
  else
    db_user=$(read_env_value "$env_file" "POSTGRES_USER")
  fi
  db_name=$(read_env_value "$env_file" "POSTGRES_DB")
  db_user="${db_user:-postgres}"
  db_name="${db_name:-$default_db}"

  if [[ ! "$db_user" =~ ^[A-Za-z_][A-Za-z0-9_]*$ || ! "$db_name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
    err "$name: POSTGRES_USER and POSTGRES_DB must be simple SQL identifiers"
    return 1
  fi

  # Start only PostgreSQL first. For an existing development volume, the
  # POSTGRES_PASSWORD environment variable does not update the stored role.
  # Synchronize it explicitly before starting the production web container.
  docker compose -f "$dir/docker-compose.yml" up -d --wait "$container"
  escaped_password=${password//\'/\'\'}
  printf 'ALTER ROLE "%s" WITH PASSWORD '\''%s'\'';\n' "$db_user" "$escaped_password" |
    docker compose -f "$dir/docker-compose.yml" exec -T "$container" \
      psql -v ON_ERROR_STOP=1 -U "$db_user" -d "$db_name" >/dev/null
  ok "$name: database credentials are synchronized"
}

# 本番起動の下ごしらえ。.env の生成シークレットを用意してから、DB の既存ロールへ
# 反映する。どの表にも載っていないアプリでは何もしない。
ensure_production_env() {
  local name="$1" dir="$2"
  ensure_prod_secrets "$name" "$dir" || return 1
  ensure_postgres_production_env "$name" "$dir" || return 1
}

# --- start用コールバック ---
_do_start() {
  local dir="$1" name="$2" prod_mode="$3"
  # 本番モード時に開発中アプリをスキップ
  if [[ $prod_mode -eq 1 ]] && is_prod_skip "$name"; then
    warn "スキップ（開発中）: $name"
    return
  fi
  # .env.example → .env 自動生成
  if [[ -f "$dir/.env.example" && ! -f "$dir/.env" ]]; then
    cp "$dir/.env.example" "$dir/.env"
    log "  .env を作成しました: $name"
  fi
  if [[ $prod_mode -eq 1 ]]; then
    local prod_compose="$dir/docker-compose.prod.yml"
    # オーバーレイが無いアプリを「本番で起動した」と書かないこと。
    # 以前はどちらの枝でも 起動[本番] と出していたので、オーバーレイを持たない
    # bank-analyzer-django（段階8で削除済み）は start --prod のたびに成功したように見えて、
    # 実際には Django の開発サーバのまま上がり続けていた。モードの記録
    # （app-modes）とコンテナは dev で正しく、嘘をついていたのは出力だけなので、
    # 両方を並べて比べる人がいない限り気づけない。
    if [[ ! -f "$prod_compose" ]]; then
      warn "$name: docker-compose.prod.yml が無いため開発モードで起動します"
      warn "  本番で動かすには他のアプリと同じ形のオーバーレイを作ってください"
      log "  起動: $name"
      compose_from_project_root -f "$dir/docker-compose.yml" up -d --remove-orphans
      return
    fi
    ensure_production_env "$name" "$dir" || return 1
    log "  起動[本番]: $name"
    compose_from_project_root \
      -f "$dir/docker-compose.yml" -f "$prod_compose" \
      up -d --build --remove-orphans
    app_record_build "$dir" "prod"
  else
    log "  起動: $name"
    compose_from_project_root -f "$dir/docker-compose.yml" up -d --remove-orphans
  fi
}

# --- stop/down用コールバック ---
_do_compose_action() {
  local dir="$1" name="$2" action="$3" label="$4"
  log "  $label: $name"
  docker compose -f "$dir/docker-compose.yml" "$action"
}

# start <app> の実体。全アプリ版と分けてあるのは、全体にしか意味の無い後始末
# （停止マーカーの解除・全体モードの記録）を1アプリの都合で動かさないため。
#
# このリポジトリは混在稼働なので「1アプリだけモードを変える」は常用の操作だが、
# 以前はその口が無く、案内も「個別に -f を並べて叩く」だった。その経路は
# ensure_production_env（本番シークレットの生成と ALTER ROLE）を丸ごと
# 飛ばすため、本番の entrypoint が開発用の既定パスワードを弾いて restart ループになる。
_start_one_app() {
  local app_name="$1" prod_mode="$2"
  require_app_arg "start" "$app_name" || return 1
  local name; name=$(basename "$RESOLVED_DIR")

  if [[ $prod_mode -eq 1 ]]; then
    log "$name を本番モードで起動します..."
  else
    log "$name を起動します..."
  fi

  # 起動そのものは全アプリ版と同じコールバックを通す（本番の下ごしらえもこの中）
  _do_start "$RESOLVED_DIR" "$name" "$prod_mode"

  # モードの記録はこのコマンドの責任。status / recover を待つと、それまで
  # app-modes は古い側のまま残る。build と recover はそこを見て作り直すので、
  # 記録が古いと切り替えたはずのアプリが元のモードへ引き戻される。
  _snapshot_one_mode "$RESOLVED_DIR" "$name"

  # 全体の停止マーカーは解除しない。「全部止めた」印を1アプリの起動で消すと
  # ウォッチドッグが残り全部も起こしてしまう。ただし黙ると「起こしたのに
  # 落ちても復旧されない」ことが誰にも見えないので、必ず出す。
  if [[ -f "$STOP_MARKER" ]]; then
    warn "$name: 全体の停止マーカーがあるため、落ちてもウォッチドッグは復旧しません"
    warn "  復旧を再開するには manage.sh start（アプリ名なし）を実行してください"
  fi

  local mode
  if [[ $prod_mode -eq 1 ]]; then mode="prod"; else mode="dev"; fi
  compose_files_for_app "$RESOLVED_DIR" "$mode"
  docker compose "${COMPOSE_FILES[@]}" ps
}

# start --recorded の1アプリぶん。記録（app-modes）どおりのモードで起こす。
# 記録が無いアプリは dev（本番シークレットの生成や ALTER ROLE を勝手に走らせない）。
_do_start_recorded() {
  local dir="$1" name="$2" pm=0
  [[ "$(read_app_mode "$dir")" == "prod" ]] && pm=1
  _do_start "$dir" "$name" "$pm" || return 1
  _snapshot_one_mode "$dir" "$name"
}

cmd_start() {
  local prod_mode=0 recorded=0
  local app=""
  # --prod とアプリ名は順不同（start --prod svf も start svf --prod も通す）
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --prod) prod_mode=1 ;;
      # 全アプリを、アプリごとに記録されたモードで起こす。新しい PC で
      # バックアップの app-modes を戻したあとに newpc が使う（混在稼働を再現する口）
      --recorded) recorded=1 ;;
      "")     ;;
      -*)     err "不明なオプション: $1"; return 1 ;;
      *)      app="$1" ;;
    esac
    shift
  done

  preflight_quick
  ensure_network

  if [[ $recorded -eq 1 && ( -n "$app" || $prod_mode -eq 1 ) ]]; then
    err "--recorded はアプリ名・--prod と一緒に使えません（全アプリを記録どおりに起こす口です）"
    return 1
  fi

  if [[ -n "$app" ]]; then
    _start_one_app "$app" "$prod_mode"
    return
  fi

  if [[ $recorded -eq 1 ]]; then
    clear_stop_marker
    # 全体のモードは記録の無いアプリの既定としてしか使われないので dev
    write_start_mode "dev"
    log "全アプリを、アプリごとに記録されたモードで起動します..."
    for_each_app _do_start_recorded
    log "全アプリの起動が完了しました"
    cmd_status
    return
  fi

  # 起動を指示した時点で「意図的な停止」は解除する（ウォッチドッグの復旧を再開させる）
  clear_stop_marker
  if [[ $prod_mode -eq 1 ]]; then write_start_mode "prod"; else write_start_mode "dev"; fi
  if [[ $prod_mode -eq 1 ]]; then
    log "全アプリを本番モードで起動します..."
  else
    log "全アプリを起動します..."
  fi
  for_each_app _do_start "$prod_mode"
  log "全アプリの起動が完了しました"
  cmd_status
}

cmd_stop() {
  log "全アプリを停止します..."
  set_stop_marker "manage.sh stop"
  for_each_app_reverse _do_compose_action "stop" "停止"
  log "全アプリを停止しました"
  warn "再開するまでウォッチドッグの自動復旧は止まります（start で解除）"
}

cmd_down() {
  log "全アプリを停止・削除します..."
  set_stop_marker "manage.sh down"
  for_each_app_reverse _do_compose_action "down" "削除"
  log "全アプリを削除しました"
  warn "再開するまでウォッチドッグの自動復旧は止まります（start で解除）"
}

# ------------------------------------
# recover - 落ちているアプリだけを起動し直す（ウォッチドッグ用）
#
# start との違いは意図的で、どれもウォッチドッグから無人で（4時間毎＋
# ログオン時に）呼ばれることに由来する:
#   - --build しない。再ビルドは数分かかるうえ、dev/prod のイメージを
#     作り替えて別物を起動してしまう
#   - 全アプリではなく「サービスが1つでも走っていないアプリ」だけを対象にする
#   - モードはアプリ単位で、そのアプリが最後に動いていた状態を踏襲する
#   - 意図的に停止中（stop / down / clean 直後）は何もしない
# ------------------------------------
RECOVER_TARGETS=0
RECOVER_SKIPPED=0
RECOVER_FAILED=0
RECOVER_NOIMAGE=0

# そのアプリの compose が使うイメージのうち、ローカルに無いものを並べる。
# COMPOSE_FILES を先に決めてから呼ぶこと（本番オーバーレイでイメージ名が変わる）。
_app_missing_images() {
  local img
  while read -r img; do
    [[ -z "$img" ]] && continue
    docker image inspect "$img" >/dev/null 2>&1 || echo "$img"
  done < <(docker compose "${COMPOSE_FILES[@]}" config --images 2>/dev/null)
}

_do_recover() {
  local dir="$1" name="$2" fallback_mode="$3"
  local expected running

  expected=$(docker compose -f "$dir/docker-compose.yml" config --services 2>/dev/null | grep -c . || true)
  running=$(docker compose -f "$dir/docker-compose.yml" ps --status running --services 2>/dev/null | grep -c . || true)
  expected=${expected:-0}
  running=${running:-0}

  if [[ "$expected" -eq 0 || "$running" -ge "$expected" ]]; then
    return 0
  fi

  # このアプリが最後に動いていたときのモード。無ければ全体モードで代用する。
  local mode; mode=$(read_app_mode "$dir")
  local mode_source="記録"
  if [[ -z "$mode" ]]; then
    mode="$fallback_mode"
    mode_source="全体"
  fi

  # どちらも分からないなら触らない。prod のアプリを dev で作り直す方が、
  # 落ちたままにしておくより害が大きい。
  if [[ -z "$mode" || "$mode" == "unknown" ]]; then
    RECOVER_SKIPPED=$((RECOVER_SKIPPED + 1))
    warn "  復旧を見送り: $name（モード不明。一度 start すると記録されます）"
    return 0
  fi

  RECOVER_TARGETS=$((RECOVER_TARGETS + 1))
  warn "  復旧: $name（稼働 $running / 定義 $expected・モード $mode［$mode_source］）"

  compose_files_for_app "$dir" "$mode"

  # 失敗はここで数える。以前は err を1行出すだけで、記録には
  # status=ok recovered=1（＝試した数）しか残らなかった ── 4時間毎に
  # 「復旧しました」と書きながらアプリは落ちたまま、という prune と
  # 同じ形の握り潰しになっていた。
  # up --no-build が原理的に通らない形が1つある: イメージそのものが無い場合。
  # 2026-10-11 は13アプリがこれになっていて（コンテナもイメージも消えていた）、
  # recover を呼べたとしても失敗を13回積み上げるだけだった。先に見分けて、
  # 唯一の直し方を名前で出す。
  local missing; missing=$(_app_missing_images | paste -sd" " -)
  if [[ -n "$missing" ]]; then
    RECOVER_FAILED=$((RECOVER_FAILED + 1))
    RECOVER_NOIMAGE=$((RECOVER_NOIMAGE + 1))
    err "  復旧できません: $name（イメージがありません: $missing）"
    err "    recover は --no-build なので直せません。build $name を実行してください"
    return 0
  fi

  if ! docker compose "${COMPOSE_FILES[@]}" up -d --no-build --remove-orphans; then
    RECOVER_FAILED=$((RECOVER_FAILED + 1))
    err "  復旧に失敗しました: $name"
    return 0
  fi

  # up が 0 を返しても起動しているとは限らない（作成で止まる・すぐ落ちる）。
  # 終了コードだけ見て ok と書く形は、このリポジトリで何度も失敗を隠してきた。
  running=$(docker compose "${COMPOSE_FILES[@]}" ps --status running --services 2>/dev/null | grep -c . || true)
  if [[ "${running:-0}" -lt "$expected" ]]; then
    RECOVER_FAILED=$((RECOVER_FAILED + 1))
    err "  復旧後も起動していません: $name（稼働 ${running:-0} / 定義 $expected）"
  fi
}

# ウォッチドッグがログに残すための1行。ここだけ ASCII で出すのは、
# 呼び出し側が Windows PowerShell で、日本語のログ行はコンソールの
# コードページ次第で化けて拾えなくなるため。
#
# 同じ内容を last-run にも残す。ウォッチドッグのログは誰も開かないが、
# last-run は status と preflight が毎回読んで表示するので目に入る。
# recovered は「起動に成功した数」。failed を別に出すのは、ウォッチドッグが
# 終了コードでは失敗を見分けられないため（1アプリ失敗してもコマンド自体は成功する）。
#
# noimage は failed の内訳。イメージごと無いアプリは --no-build では
# 永久に直らないので、「失敗」だけでは4時間毎に同じ失敗が積み上がるだけで
# 直し方（build）がどこにも出ない。
recover_result() {
  echo "RECOVER_RESULT status=$1 recovered=$2 skipped=$3 failed=${4:-0} noimage=${5:-0}"
  ops_write_last_result "recover" "$1" "recovered=$2 skipped=$3 failed=${4:-0} noimage=${5:-0}"
}

cmd_recover() {
  if [[ -f "$STOP_MARKER" ]]; then
    log "意図的な停止中のため復旧しません（解除するには start）"
    sed 's/^/  /' "$STOP_MARKER" 2>/dev/null || true
    recover_result "stopped-intentionally" 0 0 0
    return 0
  fi

  if ! preflight_quick; then
    recover_result "preflight-failed" 0 0 0
    return 1
  fi

  # 復旧の前に、今動いているアプリのモードを採取しておく。次に落ちたときの
  # 判断材料はこれしかない（落ちてからでは調べようがない）。
  snapshot_app_modes

  ensure_network
  RECOVER_TARGETS=0
  RECOVER_SKIPPED=0
  RECOVER_FAILED=0
  for_each_app _do_recover "$(read_start_mode)"

  local recovered=$(( RECOVER_TARGETS - RECOVER_FAILED ))
  if [[ $RECOVER_TARGETS -eq 0 ]]; then
    log "復旧が必要なアプリはありません"
  else
    log "$recovered 件のアプリを復旧しました（対象 $RECOVER_TARGETS 件）"
  fi
  [[ $RECOVER_FAILED -gt 0 ]] && warn "$RECOVER_FAILED 件は起動に失敗しました（落ちたままです）"
  [[ $RECOVER_NOIMAGE -gt 0 ]] && warn "うち $RECOVER_NOIMAGE 件はイメージが無く、build でしか直りません"
  [[ $RECOVER_SKIPPED -gt 0 ]] && warn "$RECOVER_SKIPPED 件はモード不明のため見送りました"

  recover_result "ok" "$recovered" "$RECOVER_SKIPPED" "$RECOVER_FAILED" "$RECOVER_NOIMAGE"
}

cmd_restart() {
  require_app_arg "restart" "${1:-}"
  ensure_network
  log "$(basename "$RESOLVED_DIR") を再起動します..."
  docker compose -f "$RESOLVED_DIR/docker-compose.yml" restart
  log "$(basename "$RESOLVED_DIR") を再起動しました"
}

cmd_build() {
  require_app_arg "build" "${1:-}"
  ensure_network
  local name; name=$(basename "$RESOLVED_DIR")

  # モードを踏襲する。以前はここが base の docker-compose.yml 固定で、
  # 本番モードで動いているアプリに build を掛けると黙って dev サーバとして
  # 作り直していた（このリポジトリは実際に混在稼働している）。
  # モードを変えたいときは start --prod <app>（1アプリ）か start --prod（全アプリ）。
  # 個別に -f を並べて叩くのは不可 ── 本番パスワードの生成と ALTER ROLE が飛ぶ。
  local mode; mode=$(effective_app_mode "$RESOLVED_DIR")
  if [[ -z "$mode" ]]; then
    mode="dev"
    warn "$name: モードの記録も稼働中コンテナも無いため dev として扱います"
  fi

  [[ "$mode" == "prod" ]] && { ensure_production_env "$name" "$RESOLVED_DIR" || return 1; }
  compose_files_for_app "$RESOLVED_DIR" "$mode"

  log "$name を再ビルドして起動します（モード $mode）..."
  compose_from_project_root "${COMPOSE_FILES[@]}" up -d --build --remove-orphans
  # どのソースから作ったイメージかを残す（status / preflight / test の作り直し忘れの判定）
  app_record_build "$RESOLVED_DIR" "$mode"
  log "$name のビルドが完了しました"
}

# build --stale: ソースより古いイメージで動いているアプリを全部作り直す。
# 共有のモジュール（shared/）を直すと写しを持つアプリが一度に古くなるので、
# アプリ名を1つずつ思い出して叩く形にしない。モードは各アプリのものを踏襲する。
cmd_build_stale() {
  echo "ソースより古いイメージで動いているアプリを調べています..."
  collect_stale_apps "  "
  if [[ ${#STALE_APPS[@]} -eq 0 ]]; then
    ok "作り直しが要るアプリはありません"
    return 0
  fi
  local name failed=()
  for name in "${STALE_APPS[@]}"; do
    cmd_build "$name" || failed+=("$name")
  done
  if [[ ${#failed[@]} -gt 0 ]]; then
    err "作り直しに失敗: ${failed[*]}"
    return 1
  fi
  ok "作り直しました: ${STALE_APPS[*]}"
}

# ------------------------------------
# apply - compose の変更を稼働中のコンテナへ反映する
#
# security_opt やメモリ上限のような compose 側の設定は、コンテナを
# 作り直して初めて効く。`docker restart` では反映されない。
#
# build との違い:
#   - イメージを作り直さない（--no-build）。数分かかる再ビルドを17アプリ分
#     回さずに済む。逆に言うとソースの変更は入らない（それは build / watch）
#   - 停止中のアプリには触らない。これは「反映」であって「起動」ではないので、
#     stop.bat を押した直後に走らせても停止操作を壊さない
#   - モードはアプリ単位で踏襲する（compose_files_for_app）
# ------------------------------------
APPLY_OK=0
APPLY_SKIPPED=0
APPLY_FAILED=0

_do_apply() {
  local dir="$1" name="$2"
  local running

  running=$(docker compose -f "$dir/docker-compose.yml" ps --status running --services 2>/dev/null | grep -c . || true)
  if [[ "${running:-0}" -eq 0 ]]; then
    APPLY_SKIPPED=$((APPLY_SKIPPED + 1))
    log "  スキップ（停止中）: $name"
    return 0
  fi

  local mode; mode=$(effective_app_mode "$dir")
  [[ -z "$mode" ]] && mode="dev"
  compose_files_for_app "$dir" "$mode"

  log "  反映[$mode]: $name"
  if docker compose "${COMPOSE_FILES[@]}" up -d --no-build --remove-orphans; then
    APPLY_OK=$((APPLY_OK + 1))
  else
    APPLY_FAILED=$((APPLY_FAILED + 1))
    err "  反映に失敗しました: $name"
  fi
}

cmd_apply() {
  ensure_network
  # モード記録は動いているうちにしか採れない。作り直す前に採っておく。
  snapshot_app_modes

  if [[ -n "${1:-}" ]]; then
    require_app_arg "apply" "$1"
    print_banner "compose の変更を反映: $(basename "$RESOLVED_DIR")"
    _do_apply "$RESOLVED_DIR" "$(basename "$RESOLVED_DIR")"
  else
    print_banner "compose の変更を全アプリへ反映（再ビルドなし）"
    for_each_app _do_apply
  fi

  echo ""
  log "反映: $APPLY_OK / スキップ（停止中）: $APPLY_SKIPPED / 失敗: $APPLY_FAILED"
  [[ $APPLY_FAILED -gt 0 ]] && return 1
  return 0
}

cmd_watch() {
  require_app_arg "watch" "${1:-}"
  local name; name=$(basename "$RESOLVED_DIR")

  if ! grep -q "^\s*develop:" "$RESOLVED_DIR/docker-compose.yml"; then
    err "$name は compose watch に対応していません（docker-compose.yml に develop: がありません）"
    return 1
  fi

  ensure_network
  log "$name のソース同期を開始します（Ctrl+C で終了）"
  # --watch は --detach と併用できないため、これはフォアグラウンドで動かす。
  # --no-up にして起動は cmd_start / cmd_build に任せ、ここは同期だけを担当する。
  #
  # 注意: compose watch は「起動後の変更」しか同期しない（起動前の差分は初期同期
  # されない）。watch を止めている間に編集したものは build で取り込むこと。
  warn "watch 停止中に加えた変更は同期されません。その場合は build $name を実行してください"
  docker compose -f "$RESOLVED_DIR/docker-compose.yml" watch --no-up
}

cmd_logs() {
  require_app_arg "logs" "${1:-}"
  docker compose -f "$RESOLVED_DIR/docker-compose.yml" logs -f
}

_do_status() {
  local dir="$1" name="$2"
  docker compose -f "$dir/docker-compose.yml" ps -a --format \
    "{{.Name}}\t{{.Status}}\t{{.Ports}}" 2>/dev/null | \
    while IFS=$'\t' read -r cname cstatus cports; do
      local inspect health restarts oom
      inspect=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}-{{end}}	{{.RestartCount}}	{{.State.OOMKilled}}' "$cname" 2>/dev/null || true)
      IFS=$'\t' read -r health restarts oom <<< "$inspect"
      health=${health:-unknown}
      restarts=${restarts:-?}
      oom=${oom:-?}
      printf "%-35s %-28s %-10s %-8s %-10s %s\n" "$cname" "$cstatus" "$health" "$restarts" "$oom" "$cports"
    done
}

# unhealthy コンテナの自動再起動が本当に配線されているかを表示する。
#
# 仕組みは「compose の tax-apps.autoheal ラベル」＋「ホスト側の定期タスクが
# docker-watchdog.ps1 を呼ぶ」の2段構え。どちらが欠けても復旧は起きないが、
# 欠けていること自体はどこにも現れない（実際にタスク未登録のまま数ヶ月
# 気づかなかったことがある）ので、status で毎回見えるようにしておく。
# 無人で走る処理の「前回どうだったか」を1行で出す。
#
# タスクが登録されているかどうかは別に見ているが、登録されていても
# 失敗し続けていれば同じこと。実際、週次のリストア訓練はタスクが正常に
# 登録されたまま2週続けてロック衝突で飛び、ログに1行残るだけで
# 誰も気づかなかった。ここに出していれば status を叩いた時点で分かる。
_print_last_run_line() {
  local label="$1" name="$2" stale_hours="$3"
  local status at age detail mark=""

  if ! status=$(ops_last_result_field "$name" status); then
    echo "  $label: ★記録なし（まだ一度も完了していません）"
    return
  fi

  at=$(ops_last_result_field "$name" at || echo "?")
  age=$(ops_last_result_age_hours "$name" || echo "")
  detail=$(ops_last_result_field "$name" detail || echo "")

  if [[ "$status" != "ok" ]]; then
    mark="★"
  elif [[ -n "$age" && "$age" -gt "$stale_hours" ]]; then
    mark="★"
  fi

  printf '  %s: %s%s（%s' "$label" "$mark" "$status" "$at"
  [[ -n "$age" ]] && printf '・%s時間前' "$age"
  printf '）'
  [[ -n "$detail" ]] && printf ' %s' "$detail"
  printf '\n'
}

_print_autoheal_status() {
  echo "自動復旧（ウォッチドッグ）:"

  if command -v schtasks.exe >/dev/null 2>&1; then
    local entry name base label consequence
    for entry in "${OPS_SCHEDULED_TASKS[@]}"; do
      IFS='|' read -r name base label consequence <<< "$entry"
      if task_exists "$name"; then
        echo "  $label: 登録済み（$name）"
      else
        echo "  $label: ★未登録 — $consequence"
        echo "    登録: docker/scripts/$base.bat をダブルクリック"
      fi
    done

    # 役目を終えたタスクが残っていると、固定時刻にもう1つ無人処理が起きて
    # 同じ操作ロックを取り合う（それで消えていた復旧が通算25回ある）。
    for entry in "${OPS_RETIRED_TASKS[@]}"; do
      IFS='|' read -r name label base <<< "$entry"
      if task_exists "$name"; then
        echo "  $label: ★廃止済みのタスクが残っています（$name）"
        echo "    解除: docker/scripts/$base.bat をダブルクリック"
      fi
    done
  else
    echo "  スケジュールタスク: 確認不可（schtasks.exe が見つかりません）"
  fi

  # 見る対象としきい値は lib/ops-common.sh の OPS_WATCHED_RESULTS が唯一の定義元。
  # ここと preflight で表を二重持ちしていたときは、preflight 側にバックアップの
  # 行が無く、status=failed のバックアップが preflight を素通りしていた。
  echo "  直近の実行結果:"
  local wr_entry wr_name wr_ja wr_stale
  for wr_entry in "${OPS_WATCHED_RESULTS[@]}"; do
    IFS=: read -r wr_name wr_ja _ wr_stale <<< "$wr_entry"
    ops_watched_result_is_active "$wr_name" || continue
    _print_last_run_line "    $wr_ja" "$wr_name" "$wr_stale"
  done

  if [ -f "$OPS_ALERT_STATE_FILE" ]; then
    echo "  デスクトップの警告ファイル: 出ています（$OPS_ALERT_FILE_NAME）"
  fi

  if [ -f "$STOP_MARKER" ]; then
    echo "  復旧の一時停止: ★有効 — 意図的な停止中とみなして復旧しません"
    sed 's/^/    /' "$STOP_MARKER" 2>/dev/null || true
    echo "    解除: manage.sh start（または start-prod.bat）"
  fi

  # モードの記録が無いアプリは、落ちても recover が見送る。ウォッチドッグが
  # 登録済みでもそのアプリだけ実質無防備なので、ここに出しておく。
  snapshot_app_modes
  local unrecorded="" _dir
  for _dir in "${APPS[@]}"; do
    [[ -d "$PROJECT_ROOT/$_dir" ]] || continue
    if [[ -z "$(read_app_mode "$PROJECT_ROOT/$_dir")" ]]; then
      unrecorded="$unrecorded $(basename "$_dir")"
    fi
  done

  if [ -n "$unrecorded" ]; then
    echo "  モード未記録:★$unrecorded"
    echo "    （このアプリが落ちても復旧されません。一度起動すれば記録されます）"
  else
    echo "  アプリ別モード: 全アプリ記録済み（$APP_MODE_DIR）"
  fi

  local unlabeled=""
  local cname
  while read -r cname; do
    [ -z "$cname" ] && continue
    # healthcheck を持たないコンテナは autoheal の対象外なので数えない。
    if [ "$(docker inspect -f '{{if .State.Health}}1{{end}}' "$cname" 2>/dev/null)" != "1" ]; then
      continue
    fi
    if [ "$(docker inspect -f '{{index .Config.Labels "tax-apps.autoheal"}}' "$cname" 2>/dev/null)" != "true" ]; then
      unlabeled="$unlabeled $cname"
    fi
  done < <(docker ps --format '{{.Names}}' 2>/dev/null)

  if [ -n "$unlabeled" ]; then
    echo "  autoheal ラベル無し:★$unlabeled"
  else
    echo "  autoheal ラベル: 稼働中の healthcheck 付きコンテナすべてに付与済み"
  fi
  echo ""
}

cmd_status() {
  print_banner "Tax Apps コンテナ状態"
  echo "ネットワーク: $NETWORK_NAME"
  if docker network inspect "$NETWORK_NAME" >/dev/null 2>&1; then
    echo "  状態: 存在"
  else
    echo "  状態: 存在しない"
  fi
  echo ""
  printf "%-35s %-28s %-10s %-8s %-10s %s\n" "CONTAINER" "STATUS" "HEALTH" "RESTARTS" "OOMKILLED" "PORTS"
  echo "----------------------------------------------------------------------------------------------------"
  for_each_app _do_status
  echo "========================================"
  echo ""
  echo "ソースより古いイメージで動いているアプリ（作り直すまで前の版のまま）:"
  collect_stale_apps "  "
  if [[ ${#STALE_APPS[@]} -eq 0 ]]; then
    echo "  なし"
  else
    echo "  作り直す: docker/scripts/manage.sh build --stale"
  fi
  echo ""
  _print_autoheal_status
}

# ------------------------------------
# clean - クリーンアップ
# ------------------------------------

_do_clean_app() {
  local dir="$1" name="$2"
  echo "  削除: $name"
  docker compose -f "$dir/docker-compose.yml" down --rmi local --remove-orphans 2>/dev/null || true
}

_print_clean_done() {
  print_banner "Clean Up Complete"
  echo "  リセットアップ: ./manage.sh start"
  echo ""
}

print_docker_disk_usage() {
  if docker system df >/dev/null 2>&1; then
    docker system df
  else
    warn "Docker disk usage could not be checked"
  fi
}

port_is_listening() {
  local port="$1"

  if ss -tlnH 2>/dev/null | grep -Eq "[:.]${port}[[:space:]]" 2>/dev/null; then
    return 0
  fi

  if netstat -tln 2>/dev/null | grep -Eq "[:.]${port}[[:space:]]"; then
    return 0
  fi

  if netstat -ano -p tcp 2>/dev/null | grep -Eq "[:.]${port}[[:space:]]"; then
    return 0
  fi

  if command -v powershell.exe >/dev/null 2>&1; then
    powershell.exe -NoProfile -Command "if (Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }" >/dev/null 2>&1 && return 0
  fi

  return 1
}

is_managed_compose_project() {
  local project="$1"
  local app name

  for app in "${APPS[@]}"; do
    name=$(basename "$app")
    if [[ "$project" == "$name" ]]; then
      return 0
    fi
  done

  return 1
}

tax_apps_container_for_port() {
  local port="$1"
  local cname cports project

  while IFS=$'\t' read -r cname cports; do
    [[ -z "$cname" ]] && continue
    [[ "$cports" == *":${port}->"* ]] || continue

    project=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' "$cname" 2>/dev/null || true)
    if is_managed_compose_project "$project"; then
      echo "$cname"
      return 0
    fi
  done < <(docker ps --format '{{.Names}}	{{.Ports}}' 2>/dev/null || true)

  return 1
}

cmd_clean() {
  print_banner "Tax Apps - Clean Up"
  echo "  * Backup recommendation: ./manage.sh backup"
  echo ""

  # Step 1: コンテナ・イメージの削除
  echo "[Step 1] コンテナ・イメージの削除"
  echo ""
  echo "  以下を削除します:"
  echo "    - 全コンテナ（停止を含む）"
  echo "    - ビルドされた Docker イメージ"
  echo ""

  read -rp "  削除してよろしいですか？ (Y/N): " confirm1
  confirm1="${confirm1//$'\r'/}"
  if [[ "${confirm1,,}" != "y" ]]; then
    echo ""
    echo "キャンセルしました。"
    return 0
  fi

  echo ""
  echo "コンテナを停止・削除しています..."
  set_stop_marker "manage.sh clean"
  for_each_app_reverse _do_clean_app
  echo ""
  ok "コンテナ・イメージを削除しました"

  # ネットワーク削除
  if docker network inspect "$NETWORK_NAME" >/dev/null 2>&1; then
    docker network rm "$NETWORK_NAME" >/dev/null 2>&1 || true
    ok "$NETWORK_NAME を削除しました"
  fi

  # Step 2: データボリュームの削除（オプション）
  echo ""
  echo "[Step 2] データボリュームの削除"
  echo ""
  echo "  以下のデータを完全に削除します（元に戻せません）:"
  echo ""
  for vol in "${VOLUMES[@]}"; do
    echo "    $vol"
  done
  echo ""

  echo "  続行するには DELETE DATA と入力してください。"
  read -rp "  入力: " confirm2
  confirm2="${confirm2//$'\r'/}"
  if [[ "$confirm2" != "DELETE DATA" ]]; then
    echo ""
    echo "データの削除をスキップしました。"
    echo "コンテナ・イメージのみ削除済みです。"
    _print_clean_done
    return 0
  fi

  echo ""
  echo "データボリュームを削除しています..."
  for vol in "${VOLUMES[@]}"; do
    if docker volume inspect "$vol" >/dev/null 2>&1; then
      if docker volume rm "$vol" >/dev/null 2>&1; then
        ok "$vol"
      else
        err "$vol の削除に失敗しました"
      fi
    fi
  done

  echo ""
  ok "データボリュームを削除しました"
  _print_clean_done
}

# ------------------------------------
# clean-cache - Docker Build Cache の安全な削除
# ------------------------------------
# **絞り込みのフラグは渡さない**。Docker Desktop の builder では
# `--filter until=...` も `--max-used-space` も何も消さずに成功するため
# （実測・2026-10-07。詳細は ops-common.sh の ops_docker_prune のコメント）、
# ここは長く「7日以上使われていないものを削除」と表示しながら 0B しか消して
# いなかった。素の prune に替えてある。
cmd_clean_cache() {
  local mode="${1:-}"
  local prune_args=(builder prune --force)

  print_banner "Tax Apps - Docker Build Cache Cleanup"
  echo "  削除対象: Docker Build Cache のみ"
  echo "  保持対象: コンテナ、イメージ、ボリューム、DBデータ"
  echo ""

  case "$mode" in
    "")
      echo "  モード: 使われていない Build Cache を削除（イメージと共有している層は残る）"
      ;;
    --all)
      warn "モード: 未使用の Build Cache をすべて削除"
      warn "次回ビルドは少し遅くなる可能性があります。"
      prune_args=(builder prune --all --force)
      ;;
    *)
      err "Unknown option: $mode"
      echo "Usage: $0 clean-cache [--all]"
      return 1
      ;;
  esac

  echo ""
  echo "Before:"
  print_docker_disk_usage
  echo ""

  local confirm
  if ! read -rp "  Build Cache を削除してよろしいですか？ (Y/N): " confirm; then
    echo ""
    echo "キャンセルしました。"
    return 1
  fi

  confirm="${confirm//$'\r'/}"
  if [[ "${confirm,,}" != "y" ]]; then
    echo ""
    echo "キャンセルしました。"
    return 0
  fi

  echo ""
  docker "${prune_args[@]}"
  echo ""
  echo "After:"
  print_docker_disk_usage
}

# ------------------------------------
# test - 稼働中のコンテナの中でテストを走らせる
# ------------------------------------
# ホストに node_modules を作らないのが要点（CLAUDE.md の「ローカルを汚さない」）。
#
# 本番モードのコンテナは `npm ci --omit=dev` なので vitest が入っておらず、
# 中では走らせられない。以前はそこで「飛ばしました」と出して終わりにしていたが、
# それだとモードを切り替えた時点でテストが黙って動かなくなる
# （stock-valuation-form が実際にそうなっていて、一度も走っていなかった）。
# dev ステージを使う使い捨てサービス `<アプリ名>-test` があればそちらで回し、
# 無いときだけ理由を書いて飛ばす（黙って飛ばすと、その方が見逃される）。
# 使い捨てコンテナでテストを回す。常駐しないアプリ（run@）と、本番モードで
# 稼働中のアプリ（dev ステージの <アプリ名>-test）で同じ経路を使う。
#   -f は渡さない : base だけ＝dev ステージ。prod の上書きを混ぜない
#   --profile '*' : profiles 付きのサービスを対象に含める
#   --no-deps     : 他のサービスを巻き込まない（稼働中の本番コンテナに触らない）
#   --build       : ソースを変えた直後に古いイメージで回らないようにする
# ビルドを伴うので start / build と同じくリポジトリ直下から叩く（compose_from_project_root）。
# アプリのディレクトリから叩くと、共有の docker/Dockerfile.vite-static が Bake の
# 読み取り範囲の外になり `failed to execute bake` で止まる（7アプリが該当）。
_run_test_throwaway() {
  local dir="$1" service="$2" command="$3"
  compose_from_project_root -f "$dir/docker-compose.yml" --profile '*' \
    run --rm -T --no-deps --build "$service" sh -lc "$command"
}

# compose にそのサービスが定義されているか（profiles 付きのものも含めて見る）。
compose_has_service() {
  local dir="$1" service="$2"
  (cd "$dir" && docker compose --profile '*' config --services 2>/dev/null) | grep -qx "$service"
}

_run_one_test() {
  local app_name="$1" container="$2" command="$3"
  local dir="$PROJECT_ROOT/apps/$app_name"

  echo ""
  echo "----------------------------------------"
  echo "  $app_name"
  echo "----------------------------------------"

  # run@<サービス名>: 常駐しないアプリ。稼働中のコンテナが存在しないので、
  # 使い捨てコンテナで回す。下の「動いていないから飛ばす」判定を
  # 通すと毎回必ず飛ばされ、登録してあるのに一度も走らない状態になる。
  if [[ "$container" == run@* ]]; then
    if _run_test_throwaway "$dir" "${container#run@}" "$command"; then
      ok "$app_name: 成功"
      return 0
    fi
    err "$app_name: 失敗"
    return 1
  fi

  if ! docker ps --format '{{.Names}}' | grep -qx "$container"; then
    warn "飛ばしました: コンテナ $container が動いていません"
    echo "  起動: docker/scripts/manage.sh start $app_name"
    return 2
  fi

  local mode
  mode=$(effective_app_mode "$dir")
  if [[ "$mode" == "prod" ]]; then
    local test_service="${app_name}-test"
    if compose_has_service "$dir" "$test_service"; then
      log "本番モードで稼働中のため、dev ステージの使い捨てコンテナで回します（$test_service）"
      if _run_test_throwaway "$dir" "$test_service" "$command"; then
        ok "$app_name: 成功"
        return 0
      fi
      err "$app_name: 失敗"
      return 1
    fi
    warn "飛ばしました: 本番モードで稼働中（devDependencies が入っていません）"
    # build はモードを踏襲するので、ここで prod のまま作り直すよう案内しても意味がない。
    echo "  使い捨てコンテナで回すには docker-compose.yml へ $test_service を足してください"
    echo "  （例: apps/mcp-server, apps/stock-valuation-form）"
    echo "  dev へ戻して確認するには: docker/scripts/manage.sh start $app_name"
    echo "  （CI では常に dev 相当で回っています: .github/workflows/ci.yml）"
    return 2
  fi

  # dev のテストはコンテナの中のコードを回す。イメージに焼き込んだ部分がソースより古いと、
  # 直す前の版を検査して「成功」と出る（bind mount していないパスはこれになる）
  app_build_staleness "$dir" "$mode"
  if [[ -n "$APP_STALE_REASON" ]]; then
    warn "コンテナのイメージがソースより古いため、直す前の版をテストしています（$APP_STALE_REASON）"
    echo "  作り直してから回す: docker/scripts/manage.sh build $app_name"
    TEST_STALE_APPS+=("$app_name")
  fi

  if docker exec "$container" sh -lc "$command"; then
    ok "$app_name: 成功"
    return 0
  fi
  err "$app_name: 失敗"
  return 1
}

cmd_test() {
  local target="${1:-}"
  local entries=()

  if [[ -n "$target" ]]; then
    local dir entry
    # まず TEST_TARGETS を名前でそのまま引く。resolve_app_dir は APPS しか見ないので、
    # 常駐しないアプリ（MCP サーバー・UNMANAGED_APPS）はそこで弾かれてしまう。
    # 見つからなければ従来どおり部分一致で APPS から解決する。
    if ! entry=$(test_target_entry "$target"); then
      dir=$(resolve_app_dir "$target") || return 1
      if ! entry=$(test_target_entry "$(basename "$dir")"); then
        err "テストの登録がありません: $(basename "$dir")"
        echo "  登録済み: $(printf '%s ' "${TEST_TARGETS[@]%%:*}")"
        echo "  テストを足したら manage.sh の TEST_TARGETS へ1行追加してください。"
        return 1
      fi
    fi
    entries=("$entry")
  else
    entries=("${TEST_TARGETS[@]}")
  fi

  print_banner "Tax Apps - Test"

  TEST_STALE_APPS=()
  local passed=0 failed=0 skipped=0
  local failed_apps=()
  local e app container command rc
  for e in "${entries[@]}"; do
    IFS=: read -r app container command <<< "$e"
    rc=0
    _run_one_test "$app" "$container" "$command" || rc=$?
    case "$rc" in
      0) ((++passed)) ;;
      2) ((++skipped)) ;;
      *) ((++failed)); failed_apps+=("$app") ;;
    esac
  done

  echo ""
  echo "========================================"
  printf '  成功 %d / 失敗 %d / 飛ばした %d\n' "$passed" "$failed" "$skipped"
  echo "========================================"

  if [[ $failed -gt 0 ]]; then
    err "失敗: ${failed_apps[*]}"
    return 1
  fi
  # 古い版での「成功」は今のソースの成功ではないので、終了コードでも区別する
  if [[ ${#TEST_STALE_APPS[@]} -gt 0 ]]; then
    err "古いイメージのまま回したため、今のソースの結果ではありません: ${TEST_STALE_APPS[*]}"
    echo "  作り直してから回し直す: docker/scripts/manage.sh build --stale && docker/scripts/manage.sh test"
    return 1
  fi
  return 0
}

# ------------------------------------
# prune - 無人向けの掃除
# ------------------------------------
# clean-cache との違いは「誰も見ていない前提」。確認を訊かず、消していいものしか
# 消さず、結果を last-run に残す。無人側の入口は backup.sh の cmd_due
# （run_scheduled_prune）で、こちらは手で叩くための口。
#
# clean-cache は対話式で、しかもどのタスクからも呼ばれていなかったため、
# 一度も自動では走っていない。その間に Build Cache とぶら下がりイメージで
# 数十GB が積み上がっていた。
cmd_prune() {
  print_banner "Tax Apps - Docker Prune"
  echo "  削除対象: どのイメージからも参照されていない層 と 古い Build Cache"
  echo "  保持対象: コンテナ、使用中のイメージ、★ボリューム（DBデータ）"
  echo ""
  echo "Before:"
  print_docker_disk_usage
  echo ""

  if ops_docker_prune; then
    echo ""
    echo "After:"
    print_docker_disk_usage
    ops_write_last_result prune ok "${OPS_PRUNE_DETAIL:-docker prune done}"
    return 0
  fi

  err "Docker の掃除に失敗しました"
  ops_write_last_result prune failed "${OPS_PRUNE_DETAIL:-docker prune failed}"
  return 1
}

# ------------------------------------
# alert - デスクトップの警告ファイルを作り直す
# ------------------------------------
# 中身は last-run からの派生物なので、いつ呼んでも同じ結果になる。
# PowerShell 側（docker-watchdog.ps1）から呼ぶための入口でもある
# ── 判定ロジックを PowerShell に複製すると、しきい値が必ずズレるため。
cmd_alert() {
  ops_refresh_failure_alert

  local failures
  failures=$(ops_collect_failures)
  if [[ -z "$failures" ]]; then
    ok "異常はありません（警告ファイルがあれば削除しました）"
    return 0
  fi

  warn "異常があります:"
  printf '%s\n' "$failures" | while IFS=$'\t' read -r _name kind line; do
    [[ -n "$line" ]] || continue
    echo "  【$kind】$line"
  done
  local desktop
  if desktop=$(ops_desktop_dir); then
    echo "  警告ファイル: $(to_win_path "$desktop/$OPS_ALERT_FILE_NAME")"
  fi
  return 0
}

# ------------------------------------
# loop-check - リロードループの検知
# ------------------------------------
# 2026-10-13、private-banking の画面が毎秒4回リロードし続ける状態が数十分
# 続いた。きっかけはコンテナの作り直しで、連鎖はこう繋がっていた:
#
#   コンテナ作り直し → ゲートウェイが _next/static に 502（HTML の 50x.html）
#   → ブラウザが "Refused to execute script (MIME type text/html)" で
#     レンダリングごと失敗 → Next の dev クライアントはそれ以降、変更通知を
#     ソフト更新ではなく location.reload() で処理する（hot-reloader-app.js の
#     SERVER_COMPONENT_CHANGES は hadRuntimeError のとき完全リロード）
#   → リロード後も同じエラーが再現するので抜け出せない
#
# HTML を返す側は default.conf の @next_static_unavailable で塞いだが、
# **「なぜ dev サーバが毎回変更通知を出し続けたのか」は未解明**のまま終わった。
# 気づいたのが数十分後で、調べようとしたときには当のコンテナを作り直して
# しまっていてログが残っていなかった ── 次に起きたときに同じ目に遭わないよう、
# 検知と証拠の採取だけを無人側へ置く。
#
# 判定はゲートウェイのアクセスログ（`docker logs`。access.log は /dev/stdout
# への symlink なのでファイルとしては読めない）。_next/static や API は
# access_log off か除外しているので、数えるのは画面そのもののリクエストだけ。
# 実測では1分間に同じ URL が345回来ていた。人が手で押せる回数とは桁が違うので、
# しきい値は「1分間に同じ画面を60回以上」= 1秒に1回を1分続けた状態に置く。
LOOP_CHECK_GATEWAY_CONTAINER="${TAX_APPS_LOOP_GATEWAY:-tax-apps-gateway}"
# 窓はウォッチドッグの間隔(4時間)より広く取る。狭いと「tick と tick の間だけ
# 起きて収まったループ」をどの回も見られない。
# 広く取るぶん、**直ったあとも最長この窓ぶんは警告が残る**（検知はログに
# 残った過去の1分を見ているので、タブを閉じても窓から外れるまで見つかり
# 続ける）。見逃すより遅れて消えるほうを選んでいる。
LOOP_CHECK_WINDOW="${TAX_APPS_LOOP_WINDOW:-5h}"
LOOP_CHECK_RPM="${TAX_APPS_LOOP_RPM:-60}"
LOOP_CHECK_EVIDENCE_DIR="${TAX_APPS_LOOP_EVIDENCE_DIR:-$OPS_LOG_DIR/reload-loop}"
LOOP_CHECK_EVIDENCE_KEEP="${TAX_APPS_LOOP_EVIDENCE_KEEP:-10}"

# URL の第1セグメント -> コンテナ名。表を持たず upstreams.conf の
# $app_backend レジストリを読む（アドレスの定義元はあそこ1箇所という約束）。
loop_check_container_for_path() {
  local path="$1" segment
  segment="${path#/}"
  segment="${segment%%/*}"
  [[ -n "$segment" ]] || return 1

  awk -v seg="$segment" '
    /^[[:space:]]*map[[:space:]]+[$]app_name/ { inmap = 1; next }
    inmap && /^[[:space:]]*}/ { inmap = 0 }
    inmap && $1 == seg && $2 ~ /^[A-Za-z0-9_.-]+:[0-9]+;/ {
      split($2, a, ":"); print a[1]; exit
    }
  ' "$PROJECT_ROOT/nginx/includes/upstreams.conf" 2>/dev/null | head -1
}

# 1分あたりの最多リクエストを「件数 分 URL」の1行で返す（対象が無ければ無出力）。
loop_check_worst_minute() {
  awk '
    {
      # [13/Oct/2026:20:04:12 +0900] -> 13/Oct/2026:20:04
      ts = ""
      if (match($0, /\[[^]]+\]/)) {
        ts = substr($0, RSTART + 1, RLENGTH - 2)
        sub(/:[0-9][0-9] [+-][0-9]+$/, "", ts)
      }
      # "GET /private-banking HTTP/1.1"
      n = split($0, q, "\"")
      if (n < 2) next
      split(q[2], r, " ")
      if (r[1] != "GET") next
      url = r[2]
      if (ts == "" || url == "") next

      # 画面そのものだけを数える。静的アセットは access_log off だが、
      # 取れなかったときだけ @next_static_unavailable 経由で記録が残る。
      if (url ~ /\/_next\//) next
      if (url ~ /\/__next/) next
      if (url ~ /\/api(-v[0-9]+)?\//) next
      full = url
      sub(/\?.*/, "", url)
      # 末尾セグメントに拡張子があるもの（.js/.css/.ico など）は画面ではない
      tail = url
      sub(/.*\//, "", tail)
      if (tail ~ /\./) next

      # Next.js は画面に並ぶリンクの先を ?_rsc= 付きで先読みする。画面の表示と
      # 合算すると、同じ画面へのリンクが多い一覧を数回開いただけでしきい値を
      # 超える（2026-12-27、遺言書アプリ: 表示3回＋先読み71回を74回と数えた）。
      # _rsc の値はリンク元と取り方ごとに決まるので、クエリまで同じものだけを
      # 数えれば先読みは表示1回につき1回になる。本物のソフト更新のループは
      # 同じ値で来続けるので、これでも見逃さない。
      key = ts "\t" (full ~ /[?&]_rsc=/ ? full : url)
      if (++count[key] > max) { max = count[key]; worst = ts "\t" url }
    }
    END { if (max > 0) printf "%d\t%s\n", max, worst }
  '
}

# 見つけたときだけ、そのときのログを丸ごと残す。
# 次に起きたときに「dev サーバが何を見て変更通知を出したのか」を答えられる
# ようにするのがこのコマンドの本来の目的なので、ここが抜けると意味が無い。
loop_check_save_evidence() {
  local url="$1" minute="$2" rpm="$3" container="$4" gateway_log="$5"
  local key="$url @ $minute"

  # 窓が5時間あるので、1回のループは何回ものウォッチドッグの回に見つかる。
  # 同じ1分を採り直すと、10枠が同じ事象だけで埋まって前の事象が流れる。
  local previous
  previous=$(ls -1dt "$LOOP_CHECK_EVIDENCE_DIR"/*/ 2>/dev/null | head -1)
  if [[ -n "$previous" && -f "${previous}key" ]] &&
     [[ "$(tr -d '
' < "${previous}key")" == "$key" ]]; then
    printf '%s
' "${previous%/}"
    return 0
  fi

  local dir="$LOOP_CHECK_EVIDENCE_DIR/$(date +'%Y%m%d-%H%M%S')"
  mkdir -p "$dir" 2>/dev/null || return 1
  printf '%s
' "$key" > "$dir/key" 2>/dev/null || true

  {
    printf '検知時刻: %s\n' "$(date +'%Y-%m-%d %H:%M:%S')"
    printf 'URL: %s\n' "$url"
    printf '最多の1分: %s（%s回）\n' "$minute" "$rpm"
    printf 'しきい値: %s回/分\n' "$LOOP_CHECK_RPM"
    printf '走査した窓: 直近 %s\n' "$LOOP_CHECK_WINDOW"
    printf 'アプリのコンテナ: %s\n' "${container:-（特定できず）}"
  } > "$dir/summary.txt" 2>/dev/null || true

  # クエリ付き（?_rsc= など）も残す。無いと何を数えたのか後から確かめられない
  grep -F -e "GET $url " -e "GET $url?" "$gateway_log" > "$dir/gateway.log" 2>/dev/null || true

  if [[ -n "$container" ]] && docker ps --format '{{.Names}}' | grep -qx "$container"; then
    docker logs --since "$LOOP_CHECK_WINDOW" --timestamps "$container" \
      > "$dir/$container.log" 2>&1 || true
  fi

  # 古い証拠は捨てる（置き場は docker/logs 配下なので git には入らない）
  local old
  old=$(ls -1dt "$LOOP_CHECK_EVIDENCE_DIR"/*/ 2>/dev/null | tail -n +"$((LOOP_CHECK_EVIDENCE_KEEP + 1))")
  [[ -z "$old" ]] || printf '%s\n' "$old" | xargs -r rm -rf 2>/dev/null || true

  printf '%s\n' "$dir"
}

cmd_loop_check() {
  print_banner "Tax Apps - Reload Loop Check"

  if ! docker ps --format '{{.Names}}' | grep -qx "$LOOP_CHECK_GATEWAY_CONTAINER"; then
    # ゲートウェイが止まっていれば見るべきログがそもそも増えない。ここで
    # failed を書くとデスクトップの警告が「ループ検知の失敗」として出るが、
    # ゲートウェイが落ちていること自体は preflight のチェック20と recover が
    # 見ているので、二重に鳴らさない。
    warn "$LOOP_CHECK_GATEWAY_CONTAINER が動いていないので検査しません"
    ops_write_last_result "reload-loop" "ok" "gateway stopped / not checked"
    return 0
  fi

  local log_file
  log_file=$(mktemp) || return 1
  # stderr は error.log なのでアクセスログだけを取る
  if ! docker logs --since "$LOOP_CHECK_WINDOW" "$LOOP_CHECK_GATEWAY_CONTAINER" \
      > "$log_file" 2>/dev/null; then
    rm -f "$log_file"
    err "ゲートウェイのログを読めませんでした"
    ops_write_last_result "reload-loop" "failed" "docker logs failed"
    return 1
  fi

  local lines worst rpm minute url
  lines=$(wc -l < "$log_file" | tr -d ' ')
  worst=$(loop_check_worst_minute < "$log_file")
  if [[ -z "$worst" ]]; then
    rm -f "$log_file"
    ok "画面のリクエストが記録されていません（直近 $LOOP_CHECK_WINDOW・${lines}行）"
    ops_write_last_result "reload-loop" "ok" "no page requests in $LOOP_CHECK_WINDOW"
    return 0
  fi

  IFS=$'\t' read -r rpm minute url <<< "$worst"
  echo "  走査した窓: 直近 $LOOP_CHECK_WINDOW（${lines}行）"
  echo "  最多の画面: $url"
  echo "  最多の1分: $minute（${rpm}回・しきい値 ${LOOP_CHECK_RPM}回/分）"
  echo ""

  if [[ "$rpm" -lt "$LOOP_CHECK_RPM" ]]; then
    rm -f "$log_file"
    ok "リロードループは検知されませんでした"
    ops_write_last_result "reload-loop" "ok" "max ${rpm}/min < ${LOOP_CHECK_RPM} ($url)"
    return 0
  fi

  local container evidence
  container=$(loop_check_container_for_path "$url" || true)
  evidence=$(loop_check_save_evidence "$url" "$minute" "$rpm" "$container" "$log_file" || true)
  rm -f "$log_file"

  err "リロードループを検知しました: $url が $minute に ${rpm}回"
  echo "  ブラウザでその画面を開いたままにしていると直りません。タブを閉じて"
  echo "  開き直してください（コンテナの作り直し直後に起きます）。"
  [[ -z "$evidence" ]] || echo "  採取したログ: $(to_win_path "$evidence")"
  ops_write_last_result "reload-loop" "failed" \
    "${rpm}/min at $minute ($url)${evidence:+ / evidence: $(basename "$evidence")}"
  return 1
}

# ------------------------------------
# link-check - 社員台帳と各アプリの連携の失敗
# ------------------------------------
# 社員台帳は、案件管理・PB へ担当者・部署を写し、4アプリから担当件数を読む。
# どれかが失敗しても画面の隅に注記が出るだけで、誰も台帳を開かなければ
# 数日そのままになる（案件管理の担当者が古いまま、を人が気づくのは遅い）。
#
# 判定は台帳のサーバが5分おきに確かめて SQLite に残している記録（いつから・理由）
# を読むだけで、ここでは何も判定しない ── 読む先の一覧も理由の文言も
# apps/staff-directory/server/linkedApps.ts・linkHealth.ts の1か所にある。
# 一時的な失敗で鳴らさないよう、LINK_CHECK_MINUTES 分以上続いているものだけを
# 「社員台帳と〇〇の連携が〇時から失敗しています。理由… 連携の画面: …」の1行で
# 受け取り、" || " でつないで last-run の detail に残す（警告ファイルでは1行ずつに戻す）。
LINK_CHECK_CONTAINER="${TAX_APPS_LINK_CONTAINER:-staff-directory}"
LINK_CHECK_MINUTES="${TAX_APPS_LINK_ALERT_MINUTES:-30}"

cmd_link_check() {
  print_banner "Tax Apps - Staff Directory Link Check"

  if ! docker ps --format '{{.Names}}' | grep -qx "$LINK_CHECK_CONTAINER"; then
    # 台帳が止まっていれば誰も確かめていない。台帳が落ちていること自体は
    # preflight のチェック20と recover が見ているので、ここでは二重に鳴らさない
    # （loop-check のゲートウェイと同じ扱い）。
    warn "$LINK_CHECK_CONTAINER が動いていないので検査しません"
    ops_write_last_result "staff-links" "ok" "staff-directory stopped / not checked"
    return 0
  fi

  if ! [[ "$LINK_CHECK_MINUTES" =~ ^[0-9]+$ ]]; then
    err "TAX_APPS_LINK_ALERT_MINUTES は分の整数で指定してください: $LINK_CHECK_MINUTES"
    return 1
  fi

  # コンテナの中の node で読む（ホストに curl の無い PC でも動くように）。
  # 台帳は呼ばれた時点でもう一度全部を確かめてから答える。
  local body rc=0
  body=$(docker exec -e "LINK_MINUTES=$LINK_CHECK_MINUTES" "$LINK_CHECK_CONTAINER" node -e '
const port = process.env.PORT || 3031;
fetch(`http://127.0.0.1:${port}/staff-directory/api/link-health/alerts?minutes=${process.env.LINK_MINUTES}`,
      { signal: AbortSignal.timeout(60000) })
  .then((r) => { if (!r.ok) { console.error(`HTTP ${r.status}`); process.exit(2); } return r.text(); })
  .then((t) => process.stdout.write(t))
  .catch((e) => { console.error(String(e)); process.exit(3); });
' 2>/dev/null) || rc=$?
  if [[ "$rc" -ne 0 ]]; then
    err "社員台帳から連携の状態を読めませんでした（終了コード $rc）"
    ops_write_last_result "staff-links" "failed" "could not read link status from staff-directory (exit $rc)"
    return 1
  fi

  local lines
  lines=$(printf '%s\n' "$body" | tr -d '\r' | grep -v '^[[:space:]]*$' || true)
  if [[ -z "$lines" ]]; then
    ok "${LINK_CHECK_MINUTES}分以上続いている連携の失敗はありません"
    ops_write_last_result "staff-links" "ok" "no link failure over ${LINK_CHECK_MINUTES}min"
    return 0
  fi

  err "社員台帳の連携が失敗しています:"
  printf '%s\n' "$lines" | sed 's/^/  /'
  ops_write_last_result "staff-links" "failed" "$(printf '%s\n' "$lines" | awk 'NR > 1 { printf " || " } { printf "%s", $0 }')"
  return 1
}

# ------------------------------------
# Dockerfile の CRLF ガード検査
# ------------------------------------
# CRLF のまま Linux コンテナへ入った docker-entrypoint.sh は BusyBox sh が
# `set: line 2: illegal option -` で即死し、CrashLoop になる。Windows の
# core.autocrlf でチェックアウトされた作業ツリーは git status がクリーンなまま
# CRLF を保持するので、上流を直しても各PCの手元は直らない。そのため各 Dockerfile が
# `sed -i 's/\r$//'` でイメージに入る直前に正規化して防いでいる。
#
# ただしこれはステージ単位の対策で、ステージを増やしたときに片方だけ抜けても
# healthcheck もビルドも通ってしまう（実際に stock-valuation-form の dev だけ
# 抜けていて、本番は無事なのに dev が CrashLoop していた）。
#
# 検査する不変条件は「entrypoint を ENTRYPOINT/CMD に指定しているステージは、
# 自分か祖先のどこかで必ずガードを通っていること」。FROM の継承を辿るのは、
# 親でガードして子で CMD だけ差し替える書き方があるため（以前の bank-analyzer-django
# がそうだった。辿らないと誤検知になる）。
#
# ガードを欠くステージ名を1行ずつ出力する。無ければ何も出力しない。
dockerfile_missing_crlf_guard() {
  local dockerfile="$1"
  local -A parent=() guarded=() uses=()
  local order=() stage="" line base name

  while IFS= read -r line; do
    if [[ "$line" =~ ^[[:space:]]*[Ff][Rr][Oo][Mm][[:space:]]+([^[:space:]]+)([[:space:]]+[Aa][Ss][[:space:]]+([^[:space:]]+))? ]]; then
      base="${BASH_REMATCH[1]}"
      name="${BASH_REMATCH[3]}"
      # AS 名の無いステージも順序で一意にしておく（継承元にはなれない）
      [[ -n "$name" ]] || name="stage#${#order[@]}"
      stage="$name"
      order+=("$stage")
      parent["$stage"]="$base"
      guarded["$stage"]=0
      uses["$stage"]=0
      continue
    fi
    [[ -n "$stage" ]] || continue
    [[ "$line" == *docker-entrypoint* ]] || continue

    # sed / tr / dos2unix のどれでも正規化とみなす（書き方を縛らない）
    if [[ "$line" == *dos2unix* ]] || { [[ "$line" == *sed* || "$line" == *tr* ]] && [[ "$line" == *'\r'* ]]; }; then
      guarded["$stage"]=1
    elif [[ "$line" =~ ^[[:space:]]*([Ee][Nn][Tt][Rr][Yy][Pp][Oo][Ii][Nn][Tt]|[Cc][Mm][Dd])[[:space:]] ]]; then
      uses["$stage"]=1
    fi
  done < "$dockerfile"

  local cur hops found
  for stage in ${order[@]+"${order[@]}"}; do
    [[ "${uses[$stage]}" == 1 ]] || continue
    cur="$stage"
    hops=0
    found=0
    # 祖先を辿る。親がステージ名でなければ（外部イメージ）そこで打ち切り。
    while [[ -n "$cur" && $hops -lt 32 ]]; do
      if [[ "${guarded[$cur]:-0}" == 1 ]]; then
        found=1
        break
      fi
      cur="${parent[$cur]:-}"
      [[ -n "${guarded[$cur]+set}" ]] || break
      hops=$((hops + 1))
    done
    [[ $found -eq 1 ]] || printf '%s\n' "$stage"
  done
}

# ------------------------------------
# preflight - 起動前チェック
# ------------------------------------
cmd_preflight() {
  local pf_ok=0 pf_warn=0 pf_err=0

  print_banner "Tax Apps - Preflight Check"

  # 1. Docker Desktop
  if ! docker info >/dev/null 2>&1; then
    err "Docker Desktop is not running"
    echo "  Please start Docker Desktop and try again."
    ((++pf_err))
    # Summary (early exit)
    print_banner "Results:  OK=$pf_ok  WARN=$pf_warn  ERROR=$pf_err"
    echo "Errors detected. Please fix them before starting."
    echo ""
    return 1
  else
    ok "Docker Desktop is running"
    ((++pf_ok))
  fi

  # 2. docker compose
  if ! docker compose version >/dev/null 2>&1; then
    err "docker compose command not available"
    echo "  Please install Docker Compose V2."
    ((++pf_err))
  else
    ok "docker compose is available"
    ((++pf_ok))
  fi

  # 3. Compose files
  local compose_found=0 compose_missing=0
  for app in "${APPS[@]}"; do
    local dir="$PROJECT_ROOT/$app"
    if [[ -f "$dir/docker-compose.yml" ]]; then
      ((++compose_found))
    else
      local name
      name=$(basename "$app")
      warn "Missing: $name/docker-compose.yml"
      ((++compose_missing))
      ((++pf_warn))
    fi
  done
  if [[ $compose_missing -eq 0 ]]; then
    ok "All $compose_found docker-compose.yml files present"
    ((++pf_ok))
  fi

  # 4. Compose config validation
  local compose_invalid=0
  for app in "${APPS[@]}"; do
    local dir="$PROJECT_ROOT/$app"
    local name
    name=$(basename "$app")
    if [[ -f "$dir/docker-compose.yml" ]]; then
      local compose_files=(-f "$dir/docker-compose.yml")
      if [[ -f "$dir/docker-compose.prod.yml" ]]; then
        compose_files+=(-f "$dir/docker-compose.prod.yml")
      fi
      if ! docker compose "${compose_files[@]}" config --quiet >/dev/null; then
        warn "Compose config validation failed: $name"
        compose_invalid=1
        ((++pf_warn))
      fi
    fi
  done
  if [[ $compose_invalid -eq 0 ]]; then
    ok "Compose config validation passed"
    ((++pf_ok))
  fi

  # 5. Nginx configs
  local nginx_ok=1
  for cfg in "nginx/nginx.conf" "nginx/default.conf" "nginx/includes/upstreams.conf" "nginx/includes/maps.conf" "nginx/includes/proxy_params.conf"; do
    if [[ ! -f "$PROJECT_ROOT/$cfg" ]]; then
      warn "Missing: $cfg"
      nginx_ok=0
      ((++pf_warn))
    fi
  done
  if [[ $nginx_ok -eq 1 ]]; then
    ok "Nginx config files present"
    ((++pf_ok))
  fi

  # 6. ITCM .env
  local itcm_env="$PROJECT_ROOT/apps/inheritance-case-management/.env"
  if [[ ! -f "$itcm_env" ]]; then
    if [[ -f "$PROJECT_ROOT/apps/inheritance-case-management/.env.example" ]]; then
      warn "ITCM .env not found. Copy from .env.example:"
      echo "  cp .env.example .env"
    else
      warn "ITCM .env not found"
    fi
    ((++pf_warn))
  else
    ok "ITCM .env file exists"
    ((++pf_ok))
  fi

  # 7. Encrypted backup freshness
  local backup_base="$PROJECT_ROOT/docker/backups"
  local backup_key="${BACKUP_KEY_FILE:-$HOME/.tax-apps/backup.key}"
  local latest_backup=""
  latest_backup=$(find "$backup_base" -maxdepth 1 -type f -name '*.tar.gz.enc' -print 2>/dev/null |
    while IFS= read -r file; do printf '%s\t%s\n' "$(stat -c %Y "$file" 2>/dev/null || echo 0)" "$file"; done |
    sort -nr | head -1 | cut -f2-)
  if [[ -z "$latest_backup" ]]; then
    warn "No encrypted full backup found. Run: ./manage.sh backup"
    ((++pf_warn))
  else
    local backup_mtime backup_age_hours
    backup_mtime=$(stat -c %Y "$latest_backup" 2>/dev/null || echo 0)
    backup_age_hours=$(( ($(date +%s) - backup_mtime) / 3600 ))
    if [[ $backup_age_hours -gt ${BACKUP_MAX_AGE_HOURS:-26} ]]; then
      warn "Latest encrypted backup is ${backup_age_hours} hours old: $(basename "$latest_backup")"
      ((++pf_warn))
    else
      ok "Encrypted backup is current: $(basename "$latest_backup")"
      ((++pf_ok))
    fi
  fi
  if [[ ! -s "$backup_key" ]]; then
    warn "Backup key not found yet: $backup_key"
    ((++pf_warn))
  else
    ok "Backup key exists outside repository"
    ((++pf_ok))
  fi

  # 暗号化導入前の平文バックアップには .env や個人情報が含まれるため、
  # 残存していれば正常扱いせず明示的に警告する。
  local plaintext_backup_count=0
  plaintext_backup_count=$(find "$backup_base" -maxdepth 1 -type d \
    \( -name '????-??-??_??????' -o -name 'pre-restore_????-??-??_??????' \) \
    -print 2>/dev/null | wc -l | tr -d ' ')
  if [[ "$plaintext_backup_count" -gt 0 ]]; then
    warn "docker/backups に平文バックアップディレクトリが ${plaintext_backup_count} 件残っています"
    echo "  暗号化バックアップを検証後、平文コピーを移行または安全に削除してください。"
    ((++pf_warn))
  fi

  # 8. Watchdog scheduled task
  #
  # 未登録でも起動そのものは通るので、これは警告に留める。ただし未登録の間は
  # Docker が落ちても停止したコンテナがあっても誰も直さないため、preflight と
  # status の両方から見えるようにしておく（過去に数ヶ月間気づかなかった）。
  if command -v schtasks.exe >/dev/null 2>&1; then
    local task_entry task_name task_base
    for task_entry in "${OPS_SCHEDULED_TASKS[@]}"; do
      IFS='|' read -r task_name task_base _ _ <<< "$task_entry"
      if task_exists "$task_name"; then
        ok "Scheduled task is registered: $task_name"
        ((++pf_ok))
      else
        warn "Scheduled task is NOT registered: $task_name"
        echo "  Register it: docker/scripts/$task_base.bat"
        ((++pf_warn))
      fi
    done

    # 廃止したタスクの取り残し。無人処理の駆動元はウォッチドッグ1つだけに
    # してあるので、固定時刻のタスクが生き残っている PC では競走が続く。
    local retired_left=0
    for task_entry in "${OPS_RETIRED_TASKS[@]}"; do
      IFS='|' read -r task_name _ task_base <<< "$task_entry"
      if task_exists "$task_name"; then
        warn "A retired scheduled task is still registered: $task_name"
        echo "  無人処理の駆動元はウォッチドッグ1つに統合済みです。操作ロックを取り合うので解除してください。"
        echo "  Unregister it: docker/scripts/$task_base.bat"
        retired_left=1
        ((++pf_warn))
      fi
    done
    if [[ $retired_left -eq 0 ]]; then
      ok "No retired scheduled task is left registered"
      ((++pf_ok))
    fi
  fi

  # 9. Port conflicts
  local port_conflict=0
  local tax_apps_ports=()
  # 実際に host へ publish しているポートに合わせること。ここに載っていない
  # ポートの競合は preflight を素通りし、起動時に初めて bind 失敗として出る。
  local ports=(80 3000 3001 3003 3004 3007 3010 3013 3014 3015 3016 3017 3019 3020 3021 3022 3025 3026 3030)
  for p in "${ports[@]}"; do
    local owner
    if owner=$(tax_apps_container_for_port "$p"); then
      tax_apps_ports+=("$p/$owner")
    elif port_is_listening "$p"; then
      warn "Port $p is already in use"
      port_conflict=1
      ((++pf_warn))
    fi
  done
  if [[ ${#tax_apps_ports[@]} -gt 0 ]]; then
    ok "Ports already used by Tax Apps: ${tax_apps_ports[*]}"
  fi
  if [[ $port_conflict -eq 0 ]]; then
    ok "No external port conflicts detected"
    ((++pf_ok))
  fi

  # 10. Host disk space
  local free_kb
  free_kb=$(df -k "$PROJECT_ROOT" 2>/dev/null | awk 'NR==2 {print $4}' || echo "0")
  if [[ $free_kb -lt $((5*1024*1024)) ]]; then
    warn "Low disk space (less than 5GB free)"
    ((++pf_warn))
  else
    ok "Disk space OK"
    ((++pf_ok))
  fi

  # 11. Docker daemon memory
  local docker_mem_bytes
  docker_mem_bytes=$(docker info --format '{{.MemTotal}}' 2>/dev/null || echo "0")
  if [[ "$docker_mem_bytes" =~ ^[0-9]+$ && "$docker_mem_bytes" -gt 0 ]]; then
    local min_mem_bytes=$((4*1024*1024*1024))
    local docker_mem_gb=$((docker_mem_bytes / 1024 / 1024 / 1024))
    if [[ "$docker_mem_bytes" -lt "$min_mem_bytes" ]]; then
      warn "Docker memory is low (${docker_mem_gb}GB). 4GB+ is recommended for local all-app startup."
      ((++pf_warn))
    else
      ok "Docker memory OK (${docker_mem_gb}GB)"
      ((++pf_ok))
    fi
  else
    warn "Docker memory could not be checked"
    ((++pf_warn))
  fi

  # 12. Docker disk usage
  if docker system df >/dev/null 2>&1; then
    echo ""
    echo "Docker disk usage:"
    print_docker_disk_usage
    ok "Docker disk usage checked"
    ((++pf_ok))
  else
    warn "Docker disk usage could not be checked"
    ((++pf_warn))
  fi

  # 13. Dockerfile の CRLF ガード
  #
  # ビルドが通ってしまう類の抜けなので、アプリを追加したときにここで落とす。
  local guard_checked=0 guard_missing=0 entry dockerfile missing_stages
  while IFS= read -r entry; do
    dockerfile="$(dirname "$entry")/Dockerfile"
    [[ -f "$dockerfile" ]] || continue
    ((++guard_checked))
    missing_stages="$(dockerfile_missing_crlf_guard "$dockerfile" | tr '\n' ' ')"
    if [[ -n "${missing_stages// /}" ]]; then
      warn "CRLF guard missing: ${dockerfile#"$PROJECT_ROOT/"} (stage: ${missing_stages% })"
      echo "  Add to that stage: RUN sed -i 's/\\r\$//' <path>/docker-entrypoint.sh && chmod +x <path>/docker-entrypoint.sh"
      guard_missing=1
      ((++pf_warn))
    fi
  done < <(find "$PROJECT_ROOT/apps" -name docker-entrypoint.sh -not -path '*/node_modules/*' 2>/dev/null)
  if [[ $guard_missing -eq 0 ]]; then
    ok "CRLF guard present in all $guard_checked entrypoint Dockerfiles"
    ((++pf_ok))
  fi

  # 14. 無人で走る処理の直近結果
  #
  # 7 で見ているのは「バックアップファイルが出来たか」だけで、復旧や
  # リストア訓練が成功したかは誰も見ていなかった。その結果、週次の訓練は
  # ロック衝突で2週続けて飛んだままログに残るだけになっていた。
  #
  # 対象としきい値は lib/ops-common.sh の OPS_WATCHED_RESULTS に集約した。
  # ここに手書きの表を置いていたときは backup の行が抜けていて、
  # status=failed のバックアップが preflight を素通りしていた。
  local lr_entry lr_name lr_label lr_stale lr_status lr_age lr_detail
  for lr_entry in "${OPS_WATCHED_RESULTS[@]}"; do
    IFS=: read -r lr_name _ lr_label lr_stale <<< "$lr_entry"
    ops_watched_result_is_active "$lr_name" || continue
    if ! lr_status=$(ops_last_result_field "$lr_name" status); then
      warn "$lr_label has never recorded a result"
      echo "  Nothing has completed yet, or it always failed before reporting."
      ((++pf_warn))
      continue
    fi
    lr_detail=$(ops_last_result_field "$lr_name" detail || echo "")
    lr_age=$(ops_last_result_age_hours "$lr_name" || echo "")
    if [[ "$lr_status" != "ok" ]]; then
      warn "$lr_label last result: $lr_status ${lr_detail:+($lr_detail)}"
      echo "  Log: $(to_win_path "$OPS_LAST_RESULT_DIR/$lr_name")"
      ((++pf_warn))
    elif [[ -n "$lr_age" && "$lr_age" -gt "$lr_stale" ]]; then
      warn "$lr_label last succeeded ${lr_age} hours ago (over ${lr_stale}h)"
      ((++pf_warn))
    else
      ok "$lr_label last result: ok (${lr_age:-?}h ago)"
      ((++pf_ok))
    fi
  done

  # 15. 一覧の取りこぼし検査
  #
  # APPS / VOLUMES / backup.sh の対象配列はどれも手書きで、互いを照合する
  # 仕組みが無かった。実際に3種類のズレが同時に起きていた:
  #   - apps/family-tree-sample と apps/portal が APPS に無い（どちらも稼働中）
  #   - VOLUMES に実在しない項目が残っていた
  #   - insurance-app / inheritance-tax-docs のボリュームが VOLUMES に無い
  # アプリを足したときに気づけるよう、ここで毎回突き合わせる。
  local drift=0 dir_entry app_name listed a vol proj

  while IFS= read -r dir_entry; do
    [[ -n "$dir_entry" ]] || continue
    if [[ ! -f "$dir_entry/docker-compose.yml" && ! -f "$dir_entry/compose.yaml" && ! -f "$dir_entry/compose.yml" ]]; then
      continue
    fi
    app_name=$(basename "$dir_entry")
    if is_unmanaged_app "$app_name"; then
      ok "App directory is intentionally unmanaged: apps/$app_name"
      ((++pf_ok))
      continue
    fi
    listed=0
    for a in "${APPS[@]}"; do
      if [[ "$(basename "$a")" == "$app_name" ]]; then listed=1; break; fi
    done
    if [[ $listed -eq 0 ]]; then
      warn "App directory is not in APPS: apps/$app_name"
      echo "  manage.sh の start / stop / recover / status がこのアプリを一切見ません。"
      drift=1
      ((++pf_warn))
    elif [[ ! -f "$dir_entry/docker-compose.yml" ]]; then
      warn "App uses compose.yaml, not docker-compose.yml: apps/$app_name"
      echo "  for_each_app は docker-compose.yml しか見ないため黙って飛ばされます。"
      drift=1
      ((++pf_warn))
    fi
  done < <(find "$PROJECT_ROOT/apps" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | sort)

  for vol in "${VOLUMES[@]}"; do
    if ! docker volume inspect "$vol" >/dev/null 2>&1; then
      warn "VOLUMES lists a volume that does not exist: $vol"
      echo "  clean で空振りします。名前が変わったか、もう使われていません。"
      drift=1
      ((++pf_warn))
    elif ! grep -q ":$vol:" "$SCRIPT_DIR/backup.sh"; then
      warn "Data volume is not covered by backup.sh: $vol"
      echo "  clean で消えるのにバックアップされません。backup.sh の対象配列へ追加してください。"
      drift=1
      ((++pf_warn))
    fi
  done

  # 実在するのにどの一覧にも載っていないボリューム
  for a in "${APPS[@]}"; do
    proj=$(basename "$a")
    while IFS= read -r vol; do
      [[ -n "$vol" ]] || continue
      listed=0
      for v in "${VOLUMES[@]}" "${NON_DATA_VOLUMES[@]}"; do
        if [[ "$v" == "$vol" ]]; then listed=1; break; fi
      done
      if [[ $listed -eq 0 ]]; then
        warn "Volume is in neither VOLUMES nor NON_DATA_VOLUMES: $vol ($proj)"
        echo "  データなら VOLUMES と backup.sh へ、キャッシュなら NON_DATA_VOLUMES へ。"
        drift=1
        ((++pf_warn))
      fi
    done < <(docker volume ls --filter "label=com.docker.compose.project=$proj" --format '{{.Name}}' 2>/dev/null)
  done

  if [[ $drift -eq 0 ]]; then
    ok "App and volume registries are consistent"
    ((++pf_ok))
  fi

  # 16. テスト・型検査の登録漏れ
  #
  # テストを書いたのに TEST_TARGETS へ足し忘れると、manage.sh test でも CI でも
  # 走らない。「テストがある」と思い込んだまま一度も実行されない状態になるので、
  # package.json 側を正として突き合わせる。
  #
  # 型検査も同じ形で漏れる。vitest は型を見ず、dev モードは build を通らないので、
  # typecheck が test から呼ばれていなければ誰も走らせない ── private-banking は
  # スクリプトが EACCES で落ちる状態のまま、それに気づく経路が無かった。
  #
  # 走査は apps/<app>/package.json と、その1つ下（itcm の web/、portal の app/）。
  # アプリ名は apps/ 直下のディレクトリ名で、TEST_TARGETS の1列目と揃う。
  local test_drift=0 pkg pkg_app pkg_test
  while IFS= read -r pkg; do
    pkg_app=${pkg#"$PROJECT_ROOT/apps/"}
    pkg_app=${pkg_app%%/*}
    pkg_test=$(grep -o '"test"[[:space:]]*:[[:space:]]*"[^"]*"' "$pkg" || true)
    if [[ -n "$pkg_test" ]] && ! test_target_entry "$pkg_app" >/dev/null; then
      warn "App has a test script but is not in TEST_TARGETS: $pkg_app"
      echo "  manage.sh の TEST_TARGETS と .github/workflows/ci.yml の matrix へ追加してください。"
      test_drift=1
      ((++pf_warn))
    fi
    if grep -q '"typecheck"[[:space:]]*:' "$pkg" && [[ "$pkg_test" != *typecheck* && "$pkg_test" != *tsc* ]]; then
      warn "App has a typecheck script that its test script never runs: $pkg_app"
      echo "  package.json の test を \"npm run typecheck && vitest run\" の形にしてください。"
      test_drift=1
      ((++pf_warn))
    fi
  done < <(find "$PROJECT_ROOT/apps" -mindepth 2 -maxdepth 3 -name package.json -not -path '*/node_modules/*' 2>/dev/null | sort)

  local tt_entry tt_app
  for tt_entry in "${TEST_TARGETS[@]}"; do
    tt_app="${tt_entry%%:*}"
    if ! app_package_json "$tt_app" >/dev/null; then
      warn "TEST_TARGETS lists an app that does not exist: $tt_app"
      test_drift=1
      ((++pf_warn))
    elif ! grep -q "$tt_app" "$PROJECT_ROOT/.github/workflows/ci.yml" 2>/dev/null; then
      warn "TEST_TARGETS app is not in the CI matrix: $tt_app"
      echo "  .github/workflows/ci.yml の matrix へ追加してください。"
      test_drift=1
      ((++pf_warn))
    fi
  done

  if [[ $test_drift -eq 0 ]]; then
    ok "Test registry matches package.json and CI (${#TEST_TARGETS[@]} apps)"
    ((++pf_ok))
  fi

  # 17. メモリ上限と V8 のヒープ上限のズレ
  #
  # V8 の既定ヒープ上限はホストの物理メモリから決まるため、コンテナ側にだけ
  # メモリ上限を掛けると GC が走る前に cgroup の上限へ当たって OOM kill になる。
  # 実際に11アプリが上限だけ掛かった状態で、型チェック付きの lint が
  # ヒープを使い切って core dump していた。apps/CLAUDE.md に明文の規約があるのに
  # 突き合わせる仕組みが無かったので、新しいアプリを足したときに気づけるよう
  # ここで毎回見る。dev の compose だけを対象にする（本番ステージは nginx の
  # アプリが多く、Node が動かないところまで拾うと嘘の警告になる）。
  local heap_drift=0 heap_line heap_app heap_svc heap_kind heap_detail
  while IFS=$'\t' read -r heap_app heap_svc heap_kind heap_detail; do
    [[ -n "$heap_app" ]] || continue
    if [[ "$heap_kind" == "missing" ]]; then
      warn "Memory limit without NODE_OPTIONS: $heap_app / $heap_svc ($heap_detail)"
      echo "  NODE_OPTIONS: \"--max-old-space-size=…\" を environment へ足してください（上限の7割程度）。"
    else
      warn "NODE_OPTIONS heap cap is not below the memory limit: $heap_app / $heap_svc ($heap_detail)"
      echo "  ヒープ上限がコンテナの上限以上だと、GC より先に cgroup の上限へ当たります。"
    fi
    heap_drift=1
    ((++pf_warn))
  done < <(
    for heap_line in "$PROJECT_ROOT"/apps/*/docker-compose.yml; do
      [[ -f "$heap_line" ]] || continue
      awk -v app="$(basename "$(dirname "$heap_line")")" '
        function mb(v) {
          gsub(/"/, "", v)
          if (v ~ /[Gg]$/) { sub(/[Gg]$/, "", v); return v * 1024 }
          sub(/[Mm]$/, "", v); return v + 0
        }
        /^services:/ { in_svc = 1; next }
        /^[^ \t#]/   { in_svc = 0 }
        in_svc != 1  { next }
        /^  [A-Za-z0-9_-]+:[ \t]*$/ {
          svc = $1; sub(/:$/, "", svc); order[++n] = svc; in_lim = 0; next
        }
        svc == ""    { next }
        /^      NODE_ENV:/ { is_node[svc] = 1 }
        /--max-old-space-size=/ {
          match($0, /--max-old-space-size=[0-9]+/)
          cap[svc] = substr($0, RSTART + 21, RLENGTH - 21) + 0
        }
        /^        limits:/       { in_lim = 1; next }
        /^        reservations:/ { in_lim = 0; next }
        in_lim == 1 && /^          memory:/ { lim[svc] = mb($2); in_lim = 0 }
        END {
          for (i = 1; i <= n; i++) {
            s = order[i]
            if (!(s in is_node) || !(s in lim)) continue
            if (!(s in cap)) {
              printf "%s\t%s\tmissing\tlimit %dMB\n", app, s, lim[s]
            } else if (cap[s] >= lim[s]) {
              printf "%s\t%s\ttoo-large\theap %dMB >= limit %dMB\n", app, s, cap[s], lim[s]
            }
          }
        }
      ' "$heap_line"
    done
  )

  if [[ $heap_drift -eq 0 ]]; then
    ok "Node services cap the V8 heap below their memory limit"
    ((++pf_ok))
  fi

  # 18. 本番オーバーレイの欠け
  #
  # manage.sh が知っている本番の形は -f docker-compose.prod.yml の重ね合わせ1つだけ
  # （compose_files_for_app）。オーバーレイを持たないアプリは start --prod でも
  # dev のまま上がるので、「全アプリ本番モード」と言いながら1つだけ開発サーバが
  # 残り続ける。実際に bank-analyzer-django は本番サービスを compose の profiles で
  # 表現していて、その形は manage.sh からは一度も届かなかった。
  local prod_overlay_missing=0 pf_app pf_dir
  for pf_app in "${APPS[@]}"; do
    pf_dir="$PROJECT_ROOT/$pf_app"
    [[ -f "$pf_dir/docker-compose.yml" ]] || continue
    if [[ ! -f "$pf_dir/docker-compose.prod.yml" ]]; then
      warn "Production overlay is missing: $(basename "$pf_app")"
      echo "  start --prod でも開発モードのまま上がります。他のアプリと同じ形の docker-compose.prod.yml を作ってください。"
      prod_overlay_missing=1
      ((++pf_warn))
    fi
  done

  if [[ $prod_overlay_missing -eq 0 ]]; then
    ok "All managed apps have a production overlay"
    ((++pf_ok))
  fi

  # 19. ゲートウェイに外から届くファイアウォールの穴
  #
  # アプリにはログインが無く、ゲートウェイ（0.0.0.0:80）へ来る接続を送信元で絞れるのは
  # Windows ファイアウォールだけ（Docker Desktop の中継で nginx の $remote_addr は全接続が
  # 172.18.0.1 になり、nginx の allow/deny は効かない）。80番で実際に待ち受けているのは
  # com.docker.backend.exe で、Docker Desktop の初回起動時の許可ダイアログが作る
  # 「Docker Desktop Backend」は全ポート・全送信元を許可する。ポート80のルールを
  # LocalSubnet に絞っても、こちらが残っていれば素通りになる（2026-10-10 に実際そうだった）。
  # Docker Desktop の更新で作り直されうるので毎回見る。
  if command -v powershell.exe >/dev/null 2>&1; then
    local fw_open
    # shellcheck disable=SC2016  # $_ は PowerShell 側の変数
    fw_open=$(powershell.exe -NoProfile -Command '
      [Console]::OutputEncoding = [Text.Encoding]::UTF8
      Get-NetFirewallRule -Enabled True -Direction Inbound -Action Allow | Where-Object {
        ($_ | Get-NetFirewallAddressFilter).RemoteAddress -contains "Any" -and (
          ($_ | Get-NetFirewallApplicationFilter).Program -match "docker|wsl" -or
          ($_ | Get-NetFirewallPortFilter).LocalPort -contains "80")
      } | ForEach-Object { "{0} ({1})" -f $_.DisplayName, $_.Profile } | Sort-Object -Unique' 2>/dev/null | tr -d '\r') || fw_open=""
    if [[ -n "$fw_open" ]]; then
      warn "Firewall lets any remote address reach the gateway"
      while IFS= read -r line; do echo "  - $line"; done <<< "$fw_open"
      echo "  送信元を LAN に絞ってください（管理者の PowerShell）:"
      echo "  Get-NetFirewallRule -DisplayName '<上の名前>' | Set-NetFirewallRule -EdgeTraversalPolicy Block -RemoteAddress LocalSubnet"
      ((++pf_warn))
    else
      ok "Firewall limits the gateway to the local subnet"
      ((++pf_ok))
    fi
  fi

  # 20. 記録されたモードがあるのに上がっていないアプリ
  #
  # 2026-10-11、13アプリがコンテナもイメージも無い状態で落ちていたのに、
  # preflight の全項目が通った ── 「上がっているべきものが上がっているか」を
  # 見る項目が1つも無かった。ここが開いている限り、警告を増やしても
  # 「落ちているのに静か」は塞がらない。
  #
  # 落ち方は3つあり、直し方が別なので区別して出す:
  #   イメージが無い → recover(--no-build) では永久に直らない。build が要る
  #   作成のまま     → 作り直しが要る（apply も build も差分が無ければ何もしない）
  #   ただ落ちている → recover で足りる
  if [[ -f "$STOP_MARKER" ]]; then
    echo "  アプリは意図的に停止中です（起動状況のチェックは行いません）"
  else
    local down_apps=0 pf_name pf_mode pf_exp pf_run pf_missing pf_created
    for pf_app in "${APPS[@]}"; do
      pf_dir="$PROJECT_ROOT/$pf_app"
      [[ -f "$pf_dir/docker-compose.yml" ]] || continue
      pf_name=$(basename "$pf_app")

      # 一度も start していないアプリは「落ちている」ではない（チェック15が別に見る）。
      pf_mode=$(read_app_mode "$pf_dir")
      [[ -z "$pf_mode" || "$pf_mode" == "unknown" ]] && continue

      compose_files_for_app "$pf_dir" "$pf_mode"
      pf_exp=$(docker compose "${COMPOSE_FILES[@]}" config --services 2>/dev/null | grep -c . || true)
      pf_run=$(docker compose "${COMPOSE_FILES[@]}" ps --status running --services 2>/dev/null | grep -c . || true)
      pf_exp=${pf_exp:-0}
      pf_run=${pf_run:-0}
      [[ "$pf_exp" -eq 0 || "$pf_run" -ge "$pf_exp" ]] && continue

      down_apps=1
      ((++pf_warn))
      warn "Not running although its mode is recorded: $pf_name ($pf_run/$pf_exp, mode $pf_mode)"

      pf_missing=$(_app_missing_images | paste -sd" " -)
      if [[ -n "$pf_missing" ]]; then
        echo "  イメージがありません: $pf_missing"
        echo "  recover は --no-build なので直りません: manage.sh build $pf_name"
        continue
      fi

      pf_created=$(docker compose "${COMPOSE_FILES[@]}" ps -a --format '{{.Name}} {{.State}}' 2>/dev/null \
        | awk '$2 == "created" { print $1 }' | paste -sd" " -)
      if [[ -n "$pf_created" ]]; then
        echo "  作成のまま止まっています: $pf_created"
        echo "  書き込み層ごと作り直してください: cd $pf_app && docker compose up -d --force-recreate"
        continue
      fi

      echo "  manage.sh recover で起動し直せます（モードはそのまま踏襲されます）"
    done

    if [[ $down_apps -eq 0 ]]; then
      ok "Every app with a recorded mode is running"
      ((++pf_ok))
    fi
  fi

  # 21. 持ち主の死んだウォッチドッグのロック
  #
  # 殺された回のロックは残る。次の回がそれを見て「killed」を記録し自分で片付けるが、
  # 次の回が来るまでは最大4時間ある。手で見るときに分かるようにしておく
  # （ロックが残っている間、自動復旧は1回も走っていない）。
  local wd_lock="$PROJECT_ROOT/docker/logs/docker-watchdog.lock"
  if [[ -f "$wd_lock" ]]; then
    local wd_pid wd_alive
    wd_pid=$(sed -n 's/^pid=\([0-9]\+\)$/\1/p;s/^\([0-9]\+\)$/\1/p' "$wd_lock" | head -1)
    wd_alive=0
    if [[ -n "$wd_pid" ]] && command -v powershell.exe >/dev/null 2>&1; then
      powershell.exe -NoProfile -Command "exit [int](-not (Get-Process -Id $wd_pid -ErrorAction SilentlyContinue))" >/dev/null 2>&1 \
        && wd_alive=1
    fi
    if [[ "$wd_alive" -eq 1 ]]; then
      ok "A watchdog run is in progress (pid $wd_pid)"
      ((++pf_ok))
    else
      warn "A watchdog lock is left behind by a dead process (pid ${wd_pid:-unknown})"
      echo "  この間、自動復旧は走っていません。次の実行が killed として記録し、片付けます。"
      echo "  すぐ戻したいなら: rm '$wd_lock'"
      ((++pf_warn))
    fi
  else
    ok "No watchdog lock is left behind"
    ((++pf_ok))
  fi

  # 22. DB の照合順序が libc に依存していないか
  #
  # 既定が en_US.utf8 のような libc 提供の照合順序だと、並び順が「どのイメージで
  # 動かしたか」で決まる。Alpine(musl) は照合順序バージョンを返さないので
  # datcollversion が NULL になり、Postgres 自身の不一致検知まで無効になる
  # ── image: のタグを1行変えるだけで、警告ゼロで並び順が食い違う。
  # 対象は tax_apps 配下の compose から起動されたコンテナだけ（同じ PC で動く
  # 無関係なプロジェクトの DB は見ない）。停止中のアプリは見られない。
  local coll_app coll_container coll_info coll_user coll_db coll_collate coll_ctype coll_ver coll_t1
  local coll_bad=0 coll_seen=0
  while IFS=$'\t' read -r coll_app coll_container; do
    ((++coll_seen))
    if ! coll_info=$(pg_db_locale "$coll_container") || [[ -z "$coll_info" ]]; then
      warn "$coll_app: PostgreSQL へ接続できず照合順序を確認できません ($coll_container)"
      ((++pf_warn))
      continue
    fi
    IFS='|' read -r coll_user coll_db coll_collate coll_ctype coll_ver coll_t1 <<< "$coll_info"
    case "$coll_collate" in
      C|POSIX)
        case "$coll_t1" in
          C|POSIX) ;;
          *)
            ((++coll_bad))
            warn "$coll_app: $coll_db は C ですが template1 が libc 依存です (LC_COLLATE=${coll_t1:-不明})"
            echo "  リストアや Prisma の shadow DB など、素の CREATE DATABASE で作る DB がまた libc 依存になります。"
            echo "  直し方: $0 collation $coll_app --yes（template1 だけ作り直す。データには触れない）"
            ((++pf_warn))
            ;;
        esac
        ;;
      *)
        ((++coll_bad))
        warn "$coll_app: $coll_db の照合順序が libc 依存です (LC_COLLATE=$coll_collate, 記録=${coll_ver:-なし})"
        echo "  イメージの libc 系（alpine=musl / bookworm=glibc）を変えると並び順が黙って変わります。"
        echo "  直し方: $0 collation $coll_app --yes（バイト順の C へ移す。ボリュームは消さない）"
        ((++pf_warn))
        ;;
    esac
  done < <(pg_containers_in_repo)
  if [[ $coll_seen -eq 0 ]]; then
    warn "起動中の PostgreSQL が無いため照合順序を確認できません"
    ((++pf_warn))
  elif [[ $coll_bad -eq 0 ]]; then
    ok "All $coll_seen PostgreSQL database(s) use a libc-independent collation"
    ((++pf_ok))
  fi

  # 23. ホスト側に湧いた node_modules
  #
  # このリポジトリは npm をホストで動かさない（ビルドもテストも Docker の中）。
  # それでも apps/ の下に node_modules が現れることがあり、**.gitignore 済みなので
  # git status には出ない**。2026-10-13 には insurance-app / stock-valuation-form /
  # inheritance-case-management/web の3つで合計 1.6GB まで育っていた（誰も気づかないまま）。
  # しかも Windows は 260 文字を超えるパスを消せないので、深い場所へ退避すると
  # 二度と消せなくなる ── 実際に @prisma/engines の下が 261 文字を超え、rm も
  # Remove-Item もエクスプローラも Could not find a part of the path で止まった。
  # 見つけたらその場で消すこと（移さない）。走査はチェック16と同じく <app> とその1つ下まで。
  # UNMANAGED_APPS は見ない。
  local nm_path nm_found=()
  for app in "${APPS[@]}"; do
    for nm_path in "$PROJECT_ROOT/$app/node_modules" "$PROJECT_ROOT/$app"/*/node_modules; do
      [[ -d "$nm_path" ]] && nm_found+=("${nm_path#"$PROJECT_ROOT/"}")
    done
  done
  if [[ ${#nm_found[@]} -eq 0 ]]; then
    ok "No host-side node_modules under apps/"
    ((++pf_ok))
  else
    warn "ホスト側に node_modules があります (${#nm_found[@]}件)"
    for nm_path in "${nm_found[@]}"; do
      echo "  - $nm_path"
    done
    echo "  ビルドは Docker の中だけなのでホストのこれは使われません（放置すると GB 単位まで育ちます）。"
    echo "  直し方: cd '$PROJECT_ROOT' && rm -rf <上のパス>"
    echo "  ほかへ移してから消そうとしないこと ── パスが 260 文字を超えると Windows では消せなくなります。"
    ((++pf_warn))
  fi

  # 24. ソースより古いイメージで動いているアプリ（作り直し忘れ）
  #
  # 2026-11-07、shared/ の台帳モジュールを8アプリへ配ったのに作り直したのは1アプリだけで、
  # 残り7アプリは前の版のまま動き続けた。画面にもログにも何も出ない形なので、ここで見る。
  # 判定の中身は app_build_staleness（bind mount で上書きしているパスは数えない）。
  if [[ -f "$STOP_MARKER" ]]; then
    echo "  アプリは意図的に停止中です（作り直し忘れのチェックは行いません）"
  else
    local stale_out
    stale_out=$(collect_stale_apps "  ")
    if [[ -z "$stale_out" ]]; then
      ok "Every running app's image is up to date with its source"
      ((++pf_ok))
    else
      warn "ソースより古いイメージで動いているアプリがあります（作り直すまで前の版のまま）"
      echo "$stale_out"
      echo "  直し方: docker/scripts/manage.sh build --stale（モードは各アプリのものを踏襲）"
      ((++pf_warn))
    fi
  fi

  # Summary
  print_banner "Results:  OK=$pf_ok  WARN=$pf_warn  ERROR=$pf_err"

  if [[ $pf_err -gt 0 ]]; then
    echo ""
    echo "Errors detected. Please fix them before starting."
  elif [[ $pf_warn -gt 0 ]]; then
    echo ""
    echo "Warnings detected but no blocking errors."
  else
    echo ""
    echo "All checks passed!"
  fi
  echo ""
}

# ------------------------------------
# collation - DB の照合順序を libc 非依存（C）へ移す
#
# DB の既定が en_US.utf8 のような libc 提供の照合順序だと、文字列の並び順は
# 「どのイメージで動かしたか」で決まる。しかも Alpine(musl) は照合順序の
# バージョンを返さないので pg_database.datcollversion が NULL になり、
# **Postgres 自身の不一致検知が無効**になる ── image: のタグを1行変えるだけで、
# 警告ゼロのままインデックスの並び順と実際の比較結果が食い違う。
# 実際に bank-analyzer は、ある PC では musl 生まれ（記録なし）、別の PC では
# glibc 生まれ（記録 2.36）で、同じ compose の image: がどちらか一方にとって
# 必ず間違いになっていた。
#
# C は Postgres 組み込みのバイト順で、libc にもディストロの版にも依存しない。
# musl は照合テーブルを持たず strcoll≡strcmp なので、Alpine で動いてきた DB の
# 並び順はすでにバイト順そのもの ── C へ移しても**挙動は変わらない**。
# LC_CTYPE は現状のまま引き継ぐので upper()/lower() や正規表現も変わらない。
#
# **自動経路（entrypoint / apply / recover / due）には絶対に載せないこと**。
# 他の PC で稼働中の DB を無人で入れ替える形になる。手で叩く口だけにしてある。
# 引数なし＝一覧だけ / アプリ名だけ＝手順の表示だけ / --yes で実行。
# ------------------------------------

# tax_apps 配下の compose から起動された PostgreSQL コンテナだけを並べる。
# 「postgres イメージなら対象」にすると、同じ PC で動いている無関係な
# プロジェクトの DB まで拾う（実際に fleet-board が動いている）。起動に使った
# compose の working_dir ラベルで絞るので、アプリを足しても表の更新は要らない。
#
# 出力: <アプリのディレクトリ名><TAB><コンテナ名>
pg_containers_in_repo() {
  local root_norm name image wd wd_norm
  root_norm=$(to_win_path "$PROJECT_ROOT" | tr 'A-Z\\' 'a-z/')
  while IFS=$'\t' read -r name image; do
    [[ -z "$name" ]] && continue
    case "$image" in postgres:*|postgres) ;; *) continue ;; esac
    wd=$(docker inspect "$name" \
      --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' 2>/dev/null) || continue
    [[ -z "$wd" ]] && continue
    wd_norm=$(printf '%s' "$wd" | tr 'A-Z\\' 'a-z/')
    [[ "$wd_norm" == "$root_norm"/* ]] || continue
    printf '%s\t%s\n' "${wd_norm##*/}" "$name"
  done < <(docker ps --format '{{.Names}}\t{{.Image}}' 2>/dev/null)
}

# そのコンテナの DB の接続情報とロケール。接続情報はコンテナ自身の環境変数
# （POSTGRES_USER / POSTGRES_DB）から採るので、アプリごとの表を持たない。
# SQL に単引用符を入れないこと（sh -c の引用と衝突する）。NULL は -At で空になる。
#
# 6番目は template1 の照合順序。素の CREATE DATABASE はここを写すので、DB 本体を
# C へ移しても template1 が en_US.utf8 のままだと、次に作る DB がまた libc 依存になる。
# （\$\$ は sh の二重引用の中で $$ = PID に化けないようにするため。SQL の文字列リテラル）
#
# 出力: <user>|<db>|<datcollate>|<datctype>|<datcollversion（無ければ空）>|<template1 の datcollate>
pg_db_locale() {
  docker exec "$1" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -F"|" -c "select current_user, current_database(), datcollate, datctype, datcollversion, (select t.datcollate from pg_database t where t.datname = \$\$template1\$\$) from pg_database where datname = current_database()"' 2>/dev/null
}

_pg_psql() {
  local container="$1" user="$2" db="$3"; shift 3
  docker exec "$container" psql -U "$user" -d "$db" -At -v ON_ERROR_STOP=1 "$@"
}

# public スキーマの全テーブルの実件数（統計値の n_live_tup は古いことがあるので使わない）。
# 出力: <テーブル名>:<件数> を名前順に1行ずつ
_pg_table_counts() {
  _pg_psql "$1" "$2" "$3" -c "
    select c.relname || ':' ||
           (xpath('/row/n/text()',
                  query_to_xml(format('select count(*) as n from %I.%I', n.nspname, c.relname),
                               false, true, '')))[1]::text
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by c.relname"
}

# 移行中に止めたサービス（失敗した経路でも必ず起動し直すため外に持つ）
COLLATION_FILES=()
COLLATION_STOPPED=()

_collation_restart_app() {
  [[ ${#COLLATION_STOPPED[@]} -eq 0 ]] && return 0
  log "止めていたサービスを起動します: ${COLLATION_STOPPED[*]}"
  docker compose "${COLLATION_FILES[@]}" start "${COLLATION_STOPPED[@]}" >/dev/null \
    || err "起動し直せませんでした。手で start してください: ${COLLATION_STOPPED[*]}"
  COLLATION_STOPPED=()
}

_collation_list() {
  local app container info user db collate ctype ver t1 seen=0
  print_banner "DB の照合順序"
  printf '  %-28s %-20s %-12s %s\n' "アプリ" "DB" "LC_COLLATE" "判定"
  while IFS=$'\t' read -r app container; do
    ((++seen))
    if ! info=$(pg_db_locale "$container") || [[ -z "$info" ]]; then
      printf '  %-28s %s\n' "$app" "（接続できません: $container）"
      continue
    fi
    IFS='|' read -r user db collate ctype ver t1 <<< "$info"
    case "$collate" in
      C|POSIX)
        case "$t1" in
          C|POSIX) printf '  %-28s %-20s %-12s %s\n' "$app" "$db" "$collate" "OK（libc 非依存）" ;;
          *)       printf '  %-28s %-20s %-12s %s\n' "$app" "$db" "$collate" "template1 が ${t1:-不明}（要 --yes）" ;;
        esac
        ;;
      *)       printf '  %-28s %-20s %-12s %s\n' "$app" "$db" "$collate" "libc 依存（記録=${ver:-なし}）" ;;
    esac
  done < <(pg_containers_in_repo)
  echo ""
  [[ $seen -eq 0 ]] && warn "起動中の PostgreSQL が見つかりません（停止中のアプリは出ません）"
  echo "  移すには: $0 collation <app>（手順の表示）→ $0 collation <app> --yes（実行）"
}

# template1 を C で作り直す。素の CREATE DATABASE（Prisma の migrate dev が作る
# shadow DB、手で作る DB）は template1 を写すので、ここが en_US.utf8 のままだと
# DB 本体を C へ移しても、次に作られる DB がまた libc 依存になる。
# initdb で決まる値なので、既存のクラスタでは作り直す以外に変える方法が無い。
#
# template1 は中身を持たない前提（初期化直後は plpgsql だけ）。何か入っていたら
# 作り直すと消えるので、触らずに止める。DROP してから CREATE するのではなく
# 新しいものを先に作って改名で入れ替えるので、途中で失敗しても template1 が
# 無くなる瞬間は無い。
_collation_fix_template1() {
  local container="$1" user="$2" ctype="$3" objs leftovers
  local tmp=template1_c_tmp old=template1_pre_c
  if ! objs=$(_pg_psql "$container" "$user" template1 -c "
      select (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg_toast%')
           + (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname not in ('pg_catalog', 'information_schema'))
           + (select count(*) from pg_extension where extname <> 'plpgsql')"); then
    err "template1 の中身を確認できません"
    return 1
  fi
  if [[ "$objs" != "0" ]]; then
    err "template1 にオブジェクトが ${objs} 件あります。作り直すと消えるので触りません"
    return 1
  fi
  if ! leftovers=$(_pg_psql "$container" "$user" postgres \
      -c "select datname from pg_database where datname in ('$tmp', '$old') order by datname"); then
    err "$container の DB 一覧を読めません"
    return 1
  fi
  if [[ -n "$leftovers" ]]; then
    err "template1 の作り直しの残りがあります: $(echo "$leftovers" | tr '\n' ' ')"
    echo "  中身を確かめてから手で片付けてください（自動では消しません）。"
    return 1
  fi

  log "template1 を LC_COLLATE=C で作り直します"
  if ! _pg_psql "$container" "$user" postgres \
      -c "CREATE DATABASE \"$tmp\" TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE '$ctype'" >/dev/null; then
    err "新しい template1 を作れませんでした（template1 は変わっていません）"
    return 1
  fi
  _pg_psql "$container" "$user" postgres \
    -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'template1' and pid <> pg_backend_pid()" >/dev/null || true
  # 改名と DROP は IS_TEMPLATE のままでは通らない
  if ! _pg_psql "$container" "$user" postgres -c "ALTER DATABASE template1 IS_TEMPLATE false" >/dev/null \
     || ! _pg_psql "$container" "$user" postgres -c "ALTER DATABASE template1 RENAME TO \"$old\"" >/dev/null; then
    err "template1 を退避できませんでした（template1 は変わっていません）"
    _pg_psql "$container" "$user" postgres -c "ALTER DATABASE template1 IS_TEMPLATE true" >/dev/null || true
    _pg_psql "$container" "$user" postgres -c "DROP DATABASE \"$tmp\"" >/dev/null || true
    return 1
  fi
  if ! _pg_psql "$container" "$user" postgres -c "ALTER DATABASE \"$tmp\" RENAME TO template1" >/dev/null; then
    err "新しい template1 へ改名できませんでした。元へ戻します"
    _pg_psql "$container" "$user" postgres -c "ALTER DATABASE \"$old\" RENAME TO template1" >/dev/null \
      && _pg_psql "$container" "$user" postgres -c "ALTER DATABASE template1 IS_TEMPLATE true" >/dev/null \
      || err "戻せませんでした。手で: ALTER DATABASE \"$old\" RENAME TO template1; ALTER DATABASE template1 IS_TEMPLATE true;"
    return 1
  fi
  if ! _pg_psql "$container" "$user" postgres -c "ALTER DATABASE template1 IS_TEMPLATE true" >/dev/null; then
    err "template1 を IS_TEMPLATE に戻せませんでした。手で: ALTER DATABASE template1 IS_TEMPLATE true;"
    return 1
  fi
  # 中身が空であることは上で確かめてあるので、旧 template1 は残さない
  _pg_psql "$container" "$user" postgres -c "DROP DATABASE \"$old\"" >/dev/null \
    || warn "旧 template1 ($old) を消せませんでした。後で手で DROP DATABASE \"$old\"; してください"
  ok "template1 を LC_COLLATE=C へ作り直しました（LC_CTYPE=$ctype）"
}

cmd_collation() {
  local target="${1:-}" confirm="${2:-}"
  if [[ -z "$target" ]]; then
    _collation_list
    return 0
  fi

  require_app_arg "collation" "$target"
  local dir="$RESOLVED_DIR" app container info user db collate ctype ver t1
  app=$(basename "$dir")
  container=$(pg_containers_in_repo | awk -F'\t' -v a="$app" '$1 == a && !f { print $2; f = 1 }')
  if [[ -z "$container" ]]; then
    err "$app の PostgreSQL コンテナが動いていません（DB を持たないアプリか、停止中です）"
    return 1
  fi
  if ! info=$(pg_db_locale "$container") || [[ -z "$info" ]]; then
    err "$container の DB へ接続できません"
    return 1
  fi
  IFS='|' read -r user db collate ctype ver t1 <<< "$info"

  case "$collate" in
    C|POSIX)
      case "$t1" in
        C|POSIX)
          ok "$app の $db も template1 もすでに LC_COLLATE=C（libc 非依存）です。何もしません"
          return 0
          ;;
      esac
      # DB 本体は移行済み（template1 の作り直しが入る前の版で移したアプリ）
      print_banner "template1 の作り直し: $app"
      echo "  $db はすでに LC_COLLATE=$collate です。template1 だけが ${t1:-不明} のまま残っています。"
      echo "  素の CREATE DATABASE（リストア・Prisma の shadow DB など）はここを写します。"
      echo "  template1 にはデータが無いので、アプリを止めずに作り直します。"
      echo ""
      if [[ "$confirm" != "--yes" ]]; then
        warn "表示のみです（何も変わっていません）。実行: $0 collation $app --yes"
        return 0
      fi
      _collation_fix_template1 "$container" "$user" "$ctype"
      return
      ;;
  esac

  local tmp_db="${db}_c_tmp" old_db="${db}_pre_c" leftovers
  if ! leftovers=$(_pg_psql "$container" "$user" postgres \
      -c "select datname from pg_database where datname in ('$tmp_db', '$old_db') order by datname"); then
    err "$container の DB 一覧を読めません"
    return 1
  fi

  local mode db_service svc
  mode=$(effective_app_mode "$dir"); [[ -z "$mode" ]] && mode=dev
  compose_files_for_app "$dir" "$mode"
  db_service=$(docker inspect "$container" --format '{{index .Config.Labels "com.docker.compose.service"}}')
  local others=()
  while read -r svc; do
    [[ -z "$svc" || "$svc" == "$db_service" ]] && continue
    others+=("$svc")
  done < <(docker compose "${COMPOSE_FILES[@]}" ps --services --status running 2>/dev/null)

  print_banner "照合順序の移行: $app ($db)"
  echo "  現在:   LC_COLLATE=$collate  LC_CTYPE=$ctype  記録バージョン=${ver:-（なし）}"
  echo "  移行後: LC_COLLATE=C  LC_CTYPE=$ctype"
  echo ""
  echo "  1. 書き込むサービスを止める: ${others[*]:-（なし）}  ※全体の停止マーカーは置かない"
  echo "  2. pg_dump → LC_COLLATE=C の新しい DB ($tmp_db) へ復元"
  echo "  3. 全テーブルの件数を照合（1件でも違えば入れ替えずに中断）"
  echo "  4. 改名で入れ替え: $db → $old_db / $tmp_db → $db"
  echo "  5. 止めたサービスを起動"
  case "$t1" in
    C|POSIX) ;;
    *) echo "  6. template1 を LC_COLLATE=C で作り直す（今後作る DB も C になる。中身が空のときだけ）" ;;
  esac
  echo ""
  echo "  ボリュームは削除しません。旧 DB は $old_db として同じクラスタに残ります。"
  if [[ -n "$ver" ]]; then
    warn "記録バージョンがある（glibc で作られた）DB です。並び順が言語順からバイト順に変わります"
    echo "  文字列で ORDER BY している画面があれば、並びが変わって困らないか確かめてください。"
  else
    echo "  記録バージョンが無い（musl で作られた）DB なので、今の並び順もバイト順です。挙動は変わりません。"
  fi
  echo ""

  if [[ -n "$leftovers" ]]; then
    err "前回の残りがあります: $(echo "$leftovers" | tr '\n' ' ')"
    echo "  中身を確かめてから、不要なほうを手で DROP DATABASE してください（自動では消しません）。"
    return 1
  fi
  if [[ "$confirm" != "--yes" ]]; then
    warn "表示のみです（DB は変わっていません）。実行: $0 collation $app --yes"
    return 0
  fi

  # 実データを入れ替えるので、検証済みの新しいバックアップがあることを前提にする
  local bk_status bk_age dr_status dr_age
  bk_status=$(ops_last_result_field backup status 2>/dev/null || true)
  bk_age=$(ops_last_result_age_hours backup 2>/dev/null || true)
  dr_status=$(ops_last_result_field drill status 2>/dev/null || true)
  dr_age=$(ops_last_result_age_hours drill 2>/dev/null || true)
  if [[ "$bk_status" != "ok" || ! "$bk_age" =~ ^[0-9]+$ || "$dr_status" != "ok" || ! "$dr_age" =~ ^[0-9]+$ ]] \
     || (( bk_age > 24 || dr_age > 24 )); then
    err "24時間以内に成功したバックアップとリストア訓練がありません"
    echo "  backup: ${bk_status:-記録なし} (${bk_age:-?}h前) / drill: ${dr_status:-記録なし} (${dr_age:-?}h前)"
    echo "  先に $0 backup → $0 drill を通してください。"
    return 1
  fi

  COLLATION_FILES=("${COMPOSE_FILES[@]}")
  COLLATION_STOPPED=()
  if [[ ${#others[@]} -gt 0 ]]; then
    log "書き込みを止めます: ${others[*]}"
    COLLATION_STOPPED=("${others[@]}")
    if ! docker compose "${COMPOSE_FILES[@]}" stop "${others[@]}" >/dev/null; then
      err "サービスを止められませんでした（DB は変わっていません）"
      _collation_restart_app; return 1
    fi
  fi

  # コンテナ内のパス。Git Bash は引数の /tmp を Windows のパスへ書き換えるので、
  # これを渡す docker exec には MSYS_NO_PATHCONV=1 を付ける
  local dump=/tmp/tax-apps-collation.dump before after
  _pg_psql "$container" "$user" postgres \
    -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$db' and pid <> pg_backend_pid()" >/dev/null || true

  if ! before=$(_pg_table_counts "$container" "$user" "$db") || [[ -z "$before" ]]; then
    err "移行前の件数を取得できません（DB は変わっていません）"
    _collation_restart_app; return 1
  fi

  log "pg_dump 中..."
  if ! MSYS_NO_PATHCONV=1 docker exec "$container" pg_dump -U "$user" -d "$db" -Fc -f "$dump"; then
    err "pg_dump に失敗しました（DB は変わっていません）"
    _collation_restart_app; return 1
  fi

  log "LC_COLLATE=C の新しい DB を作成: $tmp_db"
  if ! _pg_psql "$container" "$user" postgres \
      -c "CREATE DATABASE \"$tmp_db\" TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE '$ctype'" >/dev/null; then
    err "新しい DB を作れませんでした（元の DB は変わっていません）"
    MSYS_NO_PATHCONV=1 docker exec "$container" rm -f "$dump" || true
    _collation_restart_app; return 1
  fi

  log "復元中..."
  if ! MSYS_NO_PATHCONV=1 docker exec "$container" pg_restore -U "$user" -d "$tmp_db" --exit-on-error "$dump"; then
    err "復元に失敗しました。元の DB は変わっていません（$tmp_db は調査用に残します）"
    MSYS_NO_PATHCONV=1 docker exec "$container" rm -f "$dump" || true
    _collation_restart_app; return 1
  fi
  MSYS_NO_PATHCONV=1 docker exec "$container" rm -f "$dump" || true

  if ! after=$(_pg_table_counts "$container" "$user" "$tmp_db") || [[ "$before" != "$after" ]]; then
    err "件数が一致しません。入れ替えは行いません（$tmp_db は調査用に残します）"
    diff <(printf '%s\n' "$before") <(printf '%s\n' "${after:-}") || true
    _collation_restart_app; return 1
  fi
  local n_tables n_rows
  n_tables=$(printf '%s\n' "$before" | wc -l | tr -d ' ')
  n_rows=$(printf '%s\n' "$before" | awk -F: '{ s += $2 } END { print s + 0 }')
  ok "件数一致: ${n_tables} テーブル / ${n_rows} 行"

  log "入れ替えます: $db → $old_db / $tmp_db → $db"
  _pg_psql "$container" "$user" postgres \
    -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$db' and pid <> pg_backend_pid()" >/dev/null || true
  if ! _pg_psql "$container" "$user" postgres -c "ALTER DATABASE \"$db\" RENAME TO \"$old_db\"" >/dev/null; then
    err "改名できませんでした（接続が残っている可能性）。元の DB は変わっていません"
    _collation_restart_app; return 1
  fi
  if ! _pg_psql "$container" "$user" postgres -c "ALTER DATABASE \"$tmp_db\" RENAME TO \"$db\"" >/dev/null; then
    err "2回目の改名に失敗しました。元へ戻します"
    _pg_psql "$container" "$user" postgres -c "ALTER DATABASE \"$old_db\" RENAME TO \"$db\"" >/dev/null \
      || err "戻せませんでした。手で: ALTER DATABASE \"$old_db\" RENAME TO \"$db\""
    _collation_restart_app; return 1
  fi

  _collation_restart_app

  info=$(pg_db_locale "$container" || true)
  IFS='|' read -r user db collate ctype ver t1 <<< "$info"
  if [[ "$collate" != "C" ]]; then
    err "入れ替え後の照合順序が C になっていません: ${collate:-不明}"
    return 1
  fi
  ok "$app の $db を LC_COLLATE=C へ移しました（LC_CTYPE=$ctype）"
  case "$t1" in
    C|POSIX) ;;
    *)
      # DB 本体はもう入れ替わっているので、ここで失敗しても移行は成功のまま。
      # 直し方（もう一度 --yes）だけ出す
      _collation_fix_template1 "$container" "$user" "$ctype" \
        || warn "template1 は未対応のままです。直してから: $0 collation $app --yes"
      ;;
  esac
  echo "  旧 DB: $old_db（同じクラスタに残しています）"
  echo "    戻す: ALTER DATABASE \"$db\" RENAME TO \"${db}_c_tmp\"; ALTER DATABASE \"$old_db\" RENAME TO \"$db\";"
  echo "    消す: 画面と件数を確かめてから DROP DATABASE \"$old_db\";（自動では消しません）"
  echo "  これで image: の libc 系（alpine=musl / bookworm=glibc）を変えても並び順は変わりません。"
}

# ------------------------------------
# メイン
# ------------------------------------
check_dependencies

COMMAND="${1:-help}"
case "$COMMAND" in
  # recover はウォッチドッグから無人で呼ばれ、日次バックアップと鉢合わせるのが
  # 常態だった（通算25回、その都度その回の復旧が丸ごと消えていた）。待てば済むので待つ。
  # ただし呼び出し側 docker-watchdog.ps1 の AppRecoveryTimeoutSeconds に
  # 殺される前に復旧本体を終える必要があるため、待ち時間は控えめにする。
  recover)
    acquire_operation_lock "$COMMAND" "$(ops_default_lock_wait 240)"
    ;;
  start|stop|down|restart|build|apply|clean|clean-cache|prune|test|collation)
    acquire_operation_lock "$COMMAND" "$(ops_default_lock_wait 120)"
    ;;
esac

case "$COMMAND" in
  start)     cmd_start "${@:2}" ;;
  recover)   cmd_recover ;;
  stop)      cmd_stop ;;
  down)      cmd_down ;;
  restart)   cmd_restart "${2:-}" ;;
  build)
    if [[ "${2:-}" == "--stale" ]]; then cmd_build_stale; else cmd_build "${2:-}"; fi
    ;;
  apply)     cmd_apply "${2:-}" ;;
  watch)     cmd_watch "${2:-}" ;;
  logs)      cmd_logs "${2:-}" ;;
  status)    cmd_status ;;
  backup)    "$SCRIPT_DIR/backup.sh" backup ;;
  restore)   "$SCRIPT_DIR/backup.sh" restore "${@:2}" ;;
  # 新しい PC で全部を戻す。ロックは backup.sh の中で必要な区間だけ取る
  newpc)     "$SCRIPT_DIR/backup.sh" newpc "${@:2}" ;;
  usb)       "$SCRIPT_DIR/backup.sh" usb "${@:2}" ;;
  verify)    "$SCRIPT_DIR/backup.sh" verify "${2:-}" ;;
  drill)     "$SCRIPT_DIR/backup.sh" drill "${2:-}" ;;
  # ウォッチドッグからの入口。何を実行するかは last-run の記録が決める。
  due)       "$SCRIPT_DIR/backup.sh" due ;;
  clean)     cmd_clean ;;
  clean-cache) cmd_clean_cache "${2:-}" ;;
  prune)     cmd_prune ;;
  test)      cmd_test "${2:-}" ;;
  alert)     cmd_alert ;;
  # ロックは取らない。backup.sh の cmd_due がロックを握ったまま呼ぶため
  # （Docker のログを読むだけで、コンテナには触らない）。
  loop-check) cmd_loop_check ;;
  # 同じくロックは取らない（台帳の API を読むだけ。due がロックを握ったまま呼ぶ）
  link-check) cmd_link_check ;;
  preflight) cmd_preflight ;;
  collation) cmd_collation "${2:-}" "${3:-}" ;;
  *)
    echo "Usage: $0 {start|recover|stop|down|restart|build|apply|watch|logs|status|test|backup|restore|newpc|usb|verify|drill|due|clean|clean-cache|prune|alert|loop-check|link-check|preflight|collation} [app-name]"
    echo ""
    echo "Commands:"
    echo "  start [app]        起動（アプリ名を省略すると全アプリ・ネットワーク自動作成）"
    echo "  start --prod [app] 本番モードで起動（アプリ名を指定するとそのアプリだけ切り替え）"
    echo "  start --recorded   全アプリをアプリごとに記録されたモードで起動（記録が無ければ開発）"
    echo "  recover            落ちているアプリだけを起動し直す（ウォッチドッグ用・再ビルドなし）"
    echo "  stop               全アプリを停止"
    echo "  down               全アプリを停止してコンテナ削除"
    echo "  restart <app>      指定アプリのみ再起動"
    echo "  build <app>        指定アプリを再ビルドして起動（稼働中のモードを踏襲）"
    echo "  build --stale      ソースより古いイメージで動いているアプリを全部作り直す（status に一覧）"
    echo "  apply [app]        compose の変更をコンテナへ反映（再ビルドなし・停止中は触らない）"
    echo "  watch <app>        ソース変更をコンテナへ同期（フォアグラウンド、Ctrl+C で終了）"
    echo "  logs <app>         指定アプリのログ表示"
    echo "  status             全アプリの状態表示"
    echo "  test [app]         稼働中のコンテナの中でテストを実行（省略時は対象すべて）"
    echo ""
    echo "Operations:"
    echo "  backup             全データベース・データをバックアップ"
    echo "  restore [app|--all] [backup] [--yes]"
    echo "                     アプリ単位でリストア（件数照合つき。--env-only / --with-env / --from は docker/RESTORE.md）"
    echo "  newpc              新しい PC でバックアップから全部を戻す（.env → 元のモードで起動 → データ）"
    echo "  usb [--set dir|--off|--show]  バックアップの外部コピー先（USB など）を選ぶ"
    echo "  verify <backup>    バックアップの復号とハッシュ照合"
    echo "  drill [backup]     リストア訓練（使い捨てDBへ実際に復元して検証。既定は最新）"
    echo "  due                期限切れの無人処理だけ実行（バックアップ・訓練・掃除・ループ検知。ウォッチドッグ用）"
    echo "  clean              コンテナ・イメージのクリーンアップ"
    echo "  clean-cache [--all] Docker Build Cache の削除（確認つき。--all は未使用のキャッシュをすべて）"
    echo "  prune              無人向けの掃除（確認なし・ボリュームは触らない）"
    echo "  alert              デスクトップの警告ファイルを作り直す"
    echo "  loop-check         画面のリロードループを検知（ウォッチドッグ用）"
    echo "  link-check         社員台帳と各アプリの連携の失敗を確かめる（ウォッチドッグ用）"
    echo "  preflight          起動前チェック"
    echo "  collation [app] [--yes] DB の照合順序を libc 非依存の C へ移す（省略時は一覧・--yes で実行）"
    echo ""
    echo "Apps:"
    for app in "${APPS[@]}"; do
      echo "  $(basename "$app")"
    done
    ;;
esac
