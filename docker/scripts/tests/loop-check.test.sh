#!/usr/bin/env bash
# リロードループの検知が、Next.js のリンクの先読み（?_rsc=）を画面の表示と合算せず、
# 本物のループ（完全リロード・ソフト更新）は今までどおり見つけること。
set -euo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)
manage="$script_dir/../manage.sh"
test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT

fail() { printf 'NG: %s\n' "$1" >&2; exit 1; }

# manage.sh は source するとコマンドが走るので、見る関数だけを取り出す
functions=$(tr -d '\r' < "$manage" | sed -n -e '/^loop_check_worst_minute() {$/,/^}$/p' -e '/^loop_check_save_evidence() {$/,/^}$/p')
eval "$functions"
declare -F loop_check_worst_minute loop_check_save_evidence > /dev/null || fail "関数を取り出せません"

# 使い方: request <回数> <URL>
request() {
  local i
  for ((i = 0; i < $1; i++)); do
    printf '172.18.0.1 - - [27/Dec/2026:15:38:%02d +0900] "GET %s HTTP/1.1" 200 259 "-" "Mozilla/5.0" "-"\n' "$((i % 60))" "$2"
  done
}
worst() { loop_check_worst_minute | cut -f1,3; }

page=/will-drafting/cases/1/allocation/

# 一覧に並ぶ、同じ画面への71件のリンクを先読みしただけ
got=$({ request 3 "$page"; for n in $(seq 71); do request 1 "$page?issue=$n&_rsc=abc"; done; } | worst)
[[ "$got" == "3"$'\t'"$page" ]] || fail "先読みを画面の表示と合算しています: $got"
printf '先読みは合算しない: OK\n'

got=$({ request 40 "$page?tab=a"; request 40 "$page?tab=b"; } | worst)
[[ "$got" == "80"$'\t'"$page" ]] || fail "完全リロードのループを見逃しています: $got"
printf '完全リロードのループは見つける（クエリ違いは同じ画面）: OK\n'

got=$({ request 1 "$page"; request 90 "$page?_rsc=abc"; } | worst)
[[ "$got" == "90"$'\t'"$page" ]] || fail "ソフト更新のループを見逃しています: $got"
printf 'ソフト更新のループは見つける: OK\n'

got=$({ request 90 /x/api/cases; request 90 /itcm/api-v1/cases/1/schedule; request 90 /x/_next/data; request 90 /x/favicon.svg; } | worst)
[[ -z "$got" ]] || fail "画面でないものを数えています: $got"
printf '画面でないものは数えない: OK\n'

LOOP_CHECK_EVIDENCE_DIR="$test_dir/evidence" LOOP_CHECK_EVIDENCE_KEEP=10 LOOP_CHECK_RPM=60 LOOP_CHECK_WINDOW=5h
{ request 2 "$page"; request 3 "$page?_rsc=abc"; request 4 /other/; } > "$test_dir/gateway.log"
evidence=$(loop_check_save_evidence "$page" "27/Dec/2026:15:38" 60 "" "$test_dir/gateway.log")
[[ $(wc -l < "$evidence/gateway.log") -eq 5 ]] || fail "証拠にクエリ付きのアクセスが残っていません"
printf '証拠にクエリ付きのアクセスも残る: OK\n'
