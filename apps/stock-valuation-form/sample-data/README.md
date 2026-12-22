# 動作確認用ダミーデータ

このフォルダの JSON は、画面からそのまま読み込めます。

共通の操作手順は [サンプルJSONの読込](../README.md#サンプルjsonの読込) を参照してください。

## ファイル

- `01-general-large-company.json`
  - 一般の評価会社、大会社想定。
  - 第1表の1、第1表の2、第4表、第5表の基本連動確認用。
- `02-medium-company-with-dividend-rights.json`
  - 中会社想定。
  - 配当期待権、配当還元方式まわりの表示確認用。
- `03-stock-holding-specific-company.json`
  - 株式等保有特定会社想定。
  - 第7表、第8表、S1/S2 関連の確認用。
- `04-edge-zero-and-negative-values.json`
  - ゼロ値、マイナス値、未入力時判定の確認用。
  - 比準要素が 0 の強調表示や、⑪法人税の課税所得金額のマイナス入力確認に使います。
