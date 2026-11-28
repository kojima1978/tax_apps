# 相続税対策の資料サンプル

- `inheritance-tax-strategies-sample.txt`: 作成画面に取り込めるMarkdown形式の原稿（10項目）
- `inheritance-tax-strategies-sample.xlsx`: 参考資料マスタの「追加」で登録できるExcel

「土地評価の精査（減額要因）」「小規模宅地等の特例」は含みません。提供された原稿を収録しており、税制の自動判定・更新は行いません。

## 利用方法

1. `/inheritance-tax-docs/resources` の「相続税対策の一覧表を作成」を開く。
2. 画面のサンプルを編集するか、「Markdownの表を取り込む」で `.txt` を選び、「表を取り込む」を押す。
3. 「Excel出力」または「印刷／PDF保存」で配布用資料を出す。
4. 「参考資料に登録」を押し、添付済みExcelのタイトル・公開範囲を確認して登録する。

入力内容は画面を離れると消えます。続けて編集する表は「表原稿を保存」で控えてください（タイトル・備考は含みません）。

サンプルファイルは `scripts/export-strategy-sample.ts` を開発用Dockerイメージ内で実行して生成します。第1引数に出力先を指定できます。
