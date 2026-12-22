# 委任状

ポータルから [委任状](http://localhost/power-of-attorney/) を開きます。委任状・復代理委任状・使者証明書を作り、従来どおり印刷または PDF 保存します。「委任状＋使者証明書」を選ぶと、委任状の第2項が復代理人選任の権限ではなく、提出・受領などの事実行為を使者に行わせる承諾になります。会社・従業員は社員台帳を共通参照します。書類の入力途中や作成済みPDFをサーバーには保存しません。手で入れた内容があるまま画面を閉じたり、ブラウザの「戻る」で離れようとすると確認が出ます（印刷した後は、直すまで出ません）。人物DB・委任事項・金融機関・改善依頼の画面も、保存していない入力があれば同じように確認します。入力の途中で左のメニューを押すと、入力を残したまま別タブで開きます。同じブラウザに必要書類管理の被相続人名と依頼者名が保存されている場合は、初期値に入ります。印刷前に今回の氏名か確認してください。

- 作成: `/power-of-attorney/`
- 被相続人・委任者DB: `/power-of-attorney/principals`
- 委任事項マスタ: `/power-of-attorney/matters`
- 操作履歴: `/power-of-attorney/history`
- 金融機関手続きDB: `/power-of-attorney/financial-procedures`
- 改善依頼: `/power-of-attorney/improvements`

ポータルの「必要書類」欄、または従来のブックマークからアクセスできます。旧画面URLは台帳のタブ・委任者/被相続人ID付きのURLも含めて新アプリへ移動します。旧APIへの書き込みは行いません。

金融機関と手続きは別テーブルに保存します。旧整数IDを維持し、連携には `GET /power-of-attorney/api/financial-procedures/by-uuid/:uuid`（金融機関）と `GET /power-of-attorney/api/financial-procedures/procedures/:uuid`（手続き）が使えます。

改善依頼を登録または編集するときは、社員台帳から操作者を選びます。画像とあわせて、関連リンクを最大5件登録できます。コピーした画面の画像は、入力中に Ctrl+V で貼り付けられます。編集中に他の利用者が先に保存したときは「最新の内容を取り込む」で、触っていない欄だけを最新にして入力を残します。同じ欄を両方が変えたときは、相手の内容を並べて知らせます。変更履歴には操作者の社員ID、日時、保存前後の内容を記録します。外した画像は現在の依頼から消え、変更履歴から確認できます。移行前の依頼には移行時点の内容を残します。

## 既存データを引き継ぐ初回切替

**既存環境は、新アプリを最初に起動する前に実施してください。** 新規導入で引き継ぐデータがない場合は、この移行を飛ばして起動できます。以下は運用担当者向けです。今動いているアプリの更新や停止を伴う場合は、先に利用者と時間を合わせてください。

1. 旧アプリ上で委任状台帳・委任事項の編集を止め、`bash docker/scripts/manage.sh backup` で切替直前のバックアップを作ります。再開は切替確認後です。SQLite 稼働中の `resources.sqlite` をそのままコピーしないでください（WAL の変更が未収録になるため）。
2. 権限を制限した作業フォルダに、バックアップ内の `inheritance-tax-docs-data.tar.gz` にある整合済みの SQLite ファイルを `resources.sqlite` の名前で置きます。[バックアップと復元の案内](../../docker/RESTORE.md) を参照してください。データをリポジトリに入れないでください。
3. リポジトリ直下の Git Bash から以下の**移行専用コンテナ**を一度だけ実行します。これはサービスの起動・停止ではありません。ホスト側の指定フォルダは読み取り専用で、コンテナのネットワークは無効です。新ボリュームに既にデータがあれば中止します。成功時はコピーした件数と `integrity: "ok"` が出ます。日時、ID、定型文の版、ゴミ箱、相続人との紐づけ、委任状の履歴を保持します。

   ```bash
   POA_SNAPSHOT_DIR='C:/安全な作業フォルダ' \
     docker compose -f apps/power-of-attorney/docker-compose.yml \
       run --rm --build power-of-attorney-import
   ```

4. `bash docker/scripts/manage.sh start --prod power-of-attorney` で新サービスを起動します（開発なら `--prod` なし）。新URLを公開するには、`bash docker/scripts/manage.sh build gateway` と `bash docker/scripts/manage.sh build inheritance-tax-docs` でゲートウェイ／ポータルと旧アプリも反映してください。旧版の必要書類アプリで台帳を再編集しないでください。ポータルのカード、旧URLからの遷移、台帳の件数・ゴミ箱、定型文、印刷を確認してから利用を再開します。
5. 旧DB・旧バックアップは消さずに保管します。旧DBの委任状テーブルは切替前の控えで、更新されません。切替後に新アプリで登録した内容は旧DBには戻りません。旧版へ戻す必要がある場合は、新DBも別にバックアップし、旧版で入力を再開する前に差分を確認してください。

## バックアップと復元

専用ボリューム `power-of-attorney-data` の `/app/data/power-of-attorney.sqlite` に、委任状関連データ・金融機関手続きとPDF・改善依頼と画像・変更履歴を保存します。元アプリの `resources.sqlite` と共有しません。新DBは通常のバックアップ・復元の対象です。切替前のバックアップには専用DBがないため、移行手順を使用してください。暗号化されたバックアップと復元手順は [バックアップ・復元](../../docker/RESTORE.md) を参照してください。

```bash
bash docker/scripts/manage.sh status
bash docker/scripts/manage.sh test power-of-attorney
```
