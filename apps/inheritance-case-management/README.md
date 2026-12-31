# 相続税申告案件管理

[データベースER図](ER_DIAGRAM.md)

相続税申告案件の一覧、詳細、進捗、売上、紹介者、相続人/関係者、帳票、経営分析を管理する Next.js アプリです。

ゲートウェイ経由で `http://localhost/itcm/` から入ります（起動は `manage.sh` から。下の「起動と管理」）。

## 主な画面

画面の入口は、広い画面（`lg` 以上）では**左の固定サイドバー**（`components/AppSidebar.tsx`・幅 4.5rem）、
狭い画面では**上のヘッダー**（`components/AppHeader.tsx`）。入口の一覧・活性判定は `components/app-navigation.ts` 1か所。
ほかのアプリ（必要書類管理・贈与税シミュレーター）と同じ置き方で、広い画面では上の帯が無くなるぶん
一覧の表と案件詳細のタブが画面の上端から始まる（`sticky` の位置は `lg:top-0`）。
「新規案件」もサイドバーに置く（狭い画面はヘッダーの幅が足りないので案件一覧の右上。`app-navigation.ts` の `sidebarOnly`）。
一覧でだけ使う操作（更新・CSV取込/出力・まとめて削除など）はサイドバーには入れず、その画面の中に置く。
**画面の下地（slate-50）は `ClientLayout` の `main` が持つ**（各画面の枠ではなく）。各画面は `max-w-*` で中央に寄せるので、下地を画面側に付けると幅の広いモニターでは中央の塊の左右に白い帯が出て、白いサイドバーとの境が「隙間」に見える。
**設定の中の移動は上の横タブ**（`components/settings/SettingsNavigation.tsx`・一覧は `settings-menu.ts` の `SETTINGS_NAV_LINKS`）。
サイドバーを内側にもう1枚置くと入口が二重になり、本文の幅も削れるため。タブは画面が狭いと横スクロールし、
いま開いている画面のタブは自動で見える位置へ寄る。`案件一覧 > 設定 > …` のパンくずは置かない（タブ行と見出しで足りる）。
案件など設定の外から開いたときだけ `?returnTo=` を見て「前の画面へ戻る」を出す（`components/master-list/MasterReturnLink.tsx`）。

| 画面 | パス | 概要 |
| --- | --- | --- |
| 案件一覧 | `/itcm/` | 案件検索、フィルター、KPI、売上合計、案件詳細への編集導線、CSV取込/出力 |
| 新規案件 | `/itcm/new` | 相続税申告案件の新規登録 |
| 案件詳細 | `/itcm/[id]` | 基本情報、進捗、報酬/見積、遺産整理業務、立替金、相続人/関係者、初回面談シート・工程表の印刷、帳票出力、監査ログ |
| 印刷用紙 | `/itcm/papers` | お名前が空欄の初回面談シート・工程表（ご相談用）の印刷（案件の登録前に使う）。面談シートは「入力して印刷」もできる |
| 経営分析 | `/itcm/analytics` | 売上、入金日基準の年計表、部門・担当者、紹介者分析 |
| 設定 | `/itcm/settings` | 担当者・紹介元・料金表・標準工程・人物の登録、バックアップと復元、削除した案件の履歴と復元 |
| 担当者 | `/itcm/settings/staff` | 部署、担当者、社内紹介者に使う担当者マスタ（社員台帳の写し。退職日の翌日から使用停止＝候補から外れる。退職予定の人は退職日まで候補に残る。判定は `shared/staff-retirement`） |
| 紹介元 | `/itcm/settings/referral-sources` | 会社、支店、社外紹介者のマスタ |
| 遺産整理料金表 | `/itcm/settings/administrative-fees` | 遺産整理業務の手続きと料金のマスタ（Excel の書き出し・取込つき）。案件の「遺産整理」タブの選択肢になる |
| 標準工程 | `/itcm/settings/schedule` | 工程表（お客様用）で選べる内容・作業と、会社の標準工程の並び |
| 相続人 | `/itcm/settings/heir-persons` | 案件に紐づく相続人の人物マスタ |
| 関係者 | `/itcm/settings/related-party-persons` | 税理士、司法書士、不動産業者など外部関係者の人物マスタ |
| バックアップ | `/itcm/settings/backup` | 全データの保存（JSON）と、保存したファイルからの復元 |
| 削除した案件 | `/itcm/settings/deleted-cases` | 削除した案件の一覧と、1件ごとの変更履歴。「元に戻す」で案件一覧へ戻す。「完全に消す」で控えと履歴を消す |
| 使い方 | `/itcm/help` | 利用者向けの操作説明書（目次＋15節、印刷で紙の手順書にもなる） |

## 主な機能

### 案件一覧

- 年度、案件ステータス、部門、担当者、社内紹介者、紹介会社、キーワードで絞り込み（年度の選択肢は案件のある年度＋今年度。KPI の応答の `fiscalYears`）
- 案件の年度は2015年度〜翌年度から選ぶ（今年を基準に組み立てる。範囲外の保存済みの年度も選択肢に残す。`lib/fiscal-year-options.ts`）
- フィルター状態を URL クエリへ同期し、ブラウザバックや URL 共有に対応
- KPI カード表示（押すとその条件で絞り込む）
  - 進行中（受託・手続中・最終確認）
  - 期限超過・14日以内（`DEADLINE_TRACKED_STATUSES` = 見積前・見積中・受託・手続中・最終確認、未分割を除く。行の「残N日」「N日超過」の札と同じ判定）
  - 完了
- 売上合計（表の上、表示の切り替えと同じ行。検索条件に一致する全件分）
  - 報酬額がある案件は報酬額
  - 報酬額がない案件は見積額
  - 一覧上は紹介料控除前の金額を表示
- 画面幅に収まるコンパクトなレスポンシブ表、ページネーション、行番号表示。幅 1024px 以上では表の見出しを画面の上端に固定する
- 並べ替えは見出し（被相続人・申告期限・進捗・担当・売上）を押す。1回目→逆順→標準（年度の新しい順・期限の早い順）の順に切り替わり、URL に残る。狭い画面は絞り込みの欄の「並び順」で選ぶ。並びの決まりは `lib/case-sort.ts` の1か所（年度をまたぐ・氏名はフリガナ順・進捗は段階順・担当の未設定と金額の未入力は向きによらず末尾）
- 氏名検索は被相続人と相続人の氏名・フリガナが対象で、姓と名の間の空白の有無や全角・半角を問わない（`buildNameSearchVariants`）。相続人の名前だけで当たった行には、その相続人の名前を出す
- 標準の表示は全年度で、終了案件（見送り・入金済）だけを除く。0件のときは理由（その年度に案件が無い／終了案件だけ）と「全年度を見る」「終了案件も表示」のボタンを出す（`getEmptyListNotice`）
- 年度で絞っているとき、ほかの条件に当たる案件が年度の外にもあれば「全年度では N件」を出し、押すと年度だけを外す
- 申告期限・残り日数・相続開始日（2つの日付は縦にそろえる。列が狭いときは見出しを「期限」「開始」にし、和暦を省く）、案件ステータス進捗、担当（「担当」「紹介」の見出し付き。紹介は社内紹介者がいるときだけ）、売上、請求・入金日、特記事項（最大10文字）を一覧表示（年度は、1つの年度に絞っていないときだけ特記事項の下に出す）
- 表示する列は「標準」「期限・進捗中心」「売上・入金中心」の型から選ぶか、列ごとに切り替える
- 検索の行の右端の「最近・お気に入り」から、最近開いた案件（10件）とお気に入り（50件）へ移動
  - 列の選択・最近・お気に入りはブラウザの localStorage に保存（PC・ブラウザごと。DB には入らない）
- 案件詳細へは各行の左端にある編集アイコンから遷移
- 一覧上の数値、進捗、特記事項は参照専用
- 選んだ案件の一括削除（1件ずつの削除と同じく、案件ごとに被相続人の氏名つきの削除履歴を残す）

### 案件詳細

- 8つのタブ（基本／進捗／報酬／遺産整理／立替金／相続人／関係者／変更履歴）で切り替えて編集。見出しは区分名だけ・幅をそろえた1行（件数や印はタブに出さない）。タブは URL（`?tab=`）に入るので、再読み込み・戻る／進む・リンクの貼り付けで同じタブが開く。旧リンク（`#case-progress` など）はその区分を含むタブを開いてその位置まで動く
- 切り替わるのは表示だけで、フォームの状態は1つ。隠れているタブの入力も保存され、保存前のチェックも効く（引っかかった欄があるタブへ自動で切り替える）。未保存は下部の保存バー（変更履歴タブでは未保存の変更があるときだけ出す）、未入力は保存時の「入力チェック」で分かる
- 担当者・社内紹介者は検索付きの欄（`components/ui/StaffSelect.tsx`）。並べ方・検索・自分（操作者）・最近選んだ人・退職予定の印・写しが古いときの注意は社員台帳を使う他アプリと共通の関数（`shared/staff-directory`・`shared/staff-retirement`）を通す。自分・最近は担当者だけ。保存するのは写しの ID（`Assignee.id`）のまま。部署の塊は社員台帳の部署の画面の表示順（写しの `Department.sortOrder` は台帳の部署の一覧の何番目か）、部署の中はフリガナ（写しの `Assignee.nameKana`）の読み順で、フリガナの無い人は氏名順で後ろ。カナでも引ける。欄の上端に部署のプルダウン（「すべて（62人）」「会計部（25人）」のように人数つき）を出し、選ぶとその部署だけに絞って検索欄へ戻る（打って探すのを邪魔しないよう既定は「すべて」。絞っているあいだは自分・最近を挟まず、検索語もその部署の中で当てる）。開くと候補を部署の絞り込みごと見える位置へ送る
- 未保存変更の検知と離脱確認
- 案件の削除は保存バーの「その他」の中（見出しの横には置かない）。紙を出すボタンは「面談」「工程」「見積」「請求」「依頼」で、狭い画面ではこれも「その他」に入る
- 入力途中の内容はタブごとに sessionStorage へ下書きとして残し（12時間）、再読み込みしても戻る
- 入力不足の項目（要対応・確認事項）を上部にまとめ、押すとその欄へ移動
- 一覧から開いた案件は「← 前の案件」「次の案件 →」で一覧のそのページ内を順に移動
- 氏名・フリガナは**保存するときに姓と名の間を全角スペース1つへ揃える**（前後の空白は落とし、途中の連続した空白は1つにまとめる。片方が英数字のところだけ半角スペースなので「株式会社 ABC」は崩れない）。規則は全アプリ共通の `shared/person-name` 1か所。姓と名は別の欄に分けない（様式の氏名は1マスで、関係者の欄には法人名も入るため）。既に入っている行は触らず、次にその人を保存したときに揃う（被相続人・相続人・関係者。検索は空白を落として比べるので影響しない）
- 新規登録の必須は氏名と相続開始日。相続開始日は既定値を入れず空欄から始める（今日の日付のまま登録して申告期限を誤らないため）。「入力チェック」は登録を押したあとから出し、登録後はその案件の詳細を開く。登録するまでは「基本」だけを出し、ほかのタブは登録後に出す（`getAvailableCaseDetailTabs`）
- 新規登録時は被相続人の氏名・フリガナで全年度の既存案件と重複チェック（相続開始日の一致も表示）。
  候補があれば登録前に確認を出し、「別案件として登録する」で続行
- 統合案件ステータス（見積前、見積中、見送り、受託、手続中、最終確認、申告済、請求済、入金済）を管理
- 受託日に基づく当月追加集計
- 申告完了日に基づく当月完了集計
- 申告済以降で確定ベースの報酬額が未入力の場合は「入力チェック」に出す（タブは勝手に切り替えない。押すと「報酬」タブの欄へ移る）
- ステータスに応じて受託日、申告完了日、請求日、入金日の未入力値を自動設定。ステータスを戻すと未到達の日付は消えるが、画面を開いている間は元のステータスを押し直すと元の日付に戻る（`status-milestones.ts`）。未到達の日付は欄を出さず、1行の案内だけにする
- 「入力チェック」は、要対応が無く確認事項だけのときは1行に縮める
- マイルストン日付を手動修正した場合は、その入力値を保存時にも保持
- 申告期限を法律どおりに自動計算（相続開始日の翌日から 10 か月。同じ日が無い月と、末日に亡くなった場合は月末。土日祝・12/29〜1/3 は休み明けの日。祝日は `lib/japanese-holidays.ts`）
- 日付表示は和暦併記に対応
- 楽観ロックにより同時編集の競合を検知（保存は案件の行を押さえてから版を比べるので、同時に押しても後の保存が先の保存を消さない）
- 遺産総額・申告納税額は 999,999,999,999 円まで（DB は BIGINT。API・バックアップでは数値のまま）。報酬・見積額などほかの金額は 2,147,483,647 円まで。超えたら保存せず、どの欄かを知らせる
- 監査ログで案件の作成、更新、削除履歴を確認。変更した人（`changedBy`）は、サイドバー（狭い画面はヘッダーの下）の操作者ボタンで自分を選んだときだけ氏名で残る。
  未選択でも保存は止めず「変更した人の記録なし」と出す。画面は `apiClient` が `x-operator-name` で送り、API は `lib/operator-name.ts` で読む（本人確認ではなく、選んだ名前の記録）
- 削除した案件の履歴は設定の「削除した案件」で見る。案件の番号は復元後に別の案件へ使われることがあるので、番号ではなく削除の履歴ごとに区切って出す（`audit-service.ts` の `getDeletedCaseLogs`）
- 案件を削除すると、中身（案件本体と、一緒に消える明細・工程表・人物の紐付け）を `DeletedCase` に控え、「削除した案件」から元に戻せる（`deleted-case-service.ts`）
  - 番号は消す前と同じ。その番号が別の案件に使われていたら新しい番号にし、履歴も移す。戻したら控えは消し、履歴に「元に戻す」（`RESTORE`）を残す
  - 消したあとに無くなった担当者・紹介元は空になり、無くなった相続人・関係者は紐付けが外れる。会社の統合では控えの紹介元も付け替える
  - 控えに期限は無い。氏名や金額を残さないときは「完全に消す」（`purgeDeletedCase`）で、控えとその案件の監査ログを消す。元に戻せない
    - 残るのは、案件の番号・日時・消した人だけの監査ログ1行（`entity` は `DeletedCase`、`action` は `PURGE`。画面には出さない）
    - 相続人・関係者マスタの人物は、ほかの案件でも使うので消さない。取ってあるバックアップの中身も消えず、そこから復元すると控えも戻る
  - 案件に Cascade でぶら下がる表を足したら `CASE_CHILD_TABLES` と `removeCases` にも足す（`deleted-case-service.test.ts` が schema との食い違いで落ちる）

### 進捗管理

- 工程表＝お客様用（渡す紙）、工程メモ＝社内用（予定と実績の控え）と分ける。紙に出る言葉はお客様から見た書き方にし、作業は「お客様が行うこと」「当事務所が行うこと」と主語を書く（`SCHEDULE_SIDES`）
- 工程表・工程メモ・標準工程の3画面は同じ行の部品（`components/schedule/EditableRow.tsx`）。ふだんは「回・時期・内容・印」の1行で、「直す」で1行だけ開き、並べ替え（工程表と標準工程）は左のつまみ（`components/schedule/SortableRows.tsx`）か開いた行の右下の「上へ」「下へ」、削除は開いた行の右下、追加は一覧の下（工程メモには追加・並べ替え・削除を置かない）
- 「工程メモ（社内用）」。新しい案件は「初回連絡」「初回面談」の2つ（`lib/progress-utils.ts` の `DEFAULT_PROGRESS_STEPS`）
  - 以前の既定（2回目訪問・遺産分割協議完了）が入っている登録済みの案件は、そのまま表示する
  - 受託・申告・請求・入金の日付は工程メモではなく、ステータスと連動する日付欄に持つ
- 工程ごとに完了日とメモを入力
- 回数の数え方は工程表と共通で、初回連絡＝第0回、初回面談＝第1回。保存済みの名前（初回面談・N回目訪問）は書き換えず、表示だけ `progressStepLabel` で「第N回」にする
- 予定（回数・時期・内容）を決める場所は工程表だけ。工程メモは実績の記録に絞り、回を足すボタンは置かない（工程表で増やして保存すると写る）。削除と並べ替えも置かない（回を減らすのも工程表）。備考は横幅いっぱいの複数行の欄で、書いた量に合わせて伸びる
- 工程表の保存時に、予定を工程メモへ写せる（`copyScheduleToProgress`。工程表 → 工程メモの一方向で、完了日・備考は紙に出ない）
  - 工程表の回の id（`plan-<回の id>`）で同じ行に重ね、写し直しても完了日と備考は残す。同じ回の工程（初回面談、N回目訪問）は完了日と備考を引き継いで1行にまとめ、完了日が食い違うときだけ両方残す。工程表から消えた回は、記録があれば残し、空なら外す。手で足した工程には触らない
  - 予定の時期は列に持たず、保存済みの工程表から引いて「令和9年1月ごろ」と表示する
  - 工程表と、写した工程メモは「変更を保存」（または「保存して印刷」）の1回で一緒に残る
- 「次の予定」の行の「今日完了」で完了日を1回で入れる（ほかの行にはボタンを並べず、「直す」の中の「今日」「予定の日」で入れる。予定の日は、決定した日付を過ぎたときだけ出す）。開いた行は完了日と備考を横に並べ、マウスの端末では備考にすぐ書ける。工程表から写した工程があるときは、まだ済んでいない最初の回を「次の予定」として進捗タブの工程表・工程メモのすぐ上（`NextPlanCard.tsx`。続けて見るものなので間に別の欄を挟まない。ここからも「今日完了」を押せる）と案件一覧に出す。時期を過ぎたら、進捗タブでは「予定を過ぎています」、案件一覧では「超過」と知らせる。一覧の表は行を高くしないよう「11月ごろ 超過」（決定した日付があれば「12/15（火）」。今年でなければ年を付ける）の1行だけにする（判定は `lib/next-plan.ts`。月だけの予定は月末まで）。工程表とお渡し用の紙の「今回」も同じ回にする（`findCurrentScheduleId`。工程メモに写さない案件だけ、今日の月で決めて手で移せる）
- 進捗日付とステータスの整合性を保存時にチェック
- 進捗に応じたステータス変更を提案
- 初回面談シートと工程表は、どのタブからでも画面下の「面談」「工程」で印刷できる（狭い画面では「その他」の中）。工程表は会社名を確かめ、「ご相談用を印刷」か「保存して印刷」を選ぶ
- 初回面談シート（`components/print/InterviewSheet.tsx`）を A4 縦2枚で印刷。1枚目は相談者・亡くなられた方・ご家族・遺言、2枚目は財産・借入金・過去の贈与・次回までのご用意。お客様が疲れないよう印を付ける欄を中心にし、項目を足すときも2枚に収める
  - 面談シートと工程表（お渡し用・ご相談用）の右上に会社名・住所・電話を刷る。会社は社員台帳から選び（`components/print/CompanySelect.tsx`）、案件には保存しない。選んだ会社はブラウザーが覚え、ほかのアプリの帳票とも共通
  - お名前が分かっているときは案件の画面下の「面談」（狭い画面では「その他」の中）。画面の入力のまま、お名前・相続開始日・申告期限・担当・相続人を入れて刷る。刷る前の画面（`components/print/InterviewPrintModal.tsx`）で、案件から入る内容を確かめ、面談日（工程表の第1回に決定した日付があれば入っている）と来られた方（登録済みの相続人を押すと、お名前・続柄・電話・住所が入る）を足せる。どれも任意で、空欄は手書き用に残り、入れた内容は保存しない。分からないときは左サイドバーの「印刷用紙」で全部空欄のまま刷るか、「入力して印刷」で分かる分だけ入れる
  - 書き込んでもらう紙なので、何も保存しない
- 「工程表（お客様用）」で、申告までのおおまかな流れを A4 縦に印刷（標準工程は1枚。回数や作業が多いと2枚。直した内容は画面下の「変更を保存」で案件ごとに残る）
  - 画面は標準工程の一覧から始まり、直さなくても1回押せば印刷できる。入力欄は「直す」を押した行だけ開く（一度に1つ）。標準から直した回は「変更」、足した回は「追加」の印が付き、回ごとにも標準へ戻せる。まだ保存していないときと直した内容があるときは「保存して印刷」になり、保存できてから刷る
  - 「ご相談用を印刷」は、お客様と相談して決めるための案（A4 縦2枚）。1枚目は進め方の表と各回の「ご希望・ご都合」で、「時期の目安」の下に決定した日付を刷る（決まっていなければ手書きできる「決定　月　日」の空欄）。行の高さは1枚に収まるよう回数で分け合う。2枚目は場所・曜日・ご要望の書き込み欄。「今回」の印と当事務所の作業は載せない。刷っても保存しない（決まった内容を入れてから「保存して印刷」する）
  - 案件を登録する前（名前がまだ分からないとき）は、左サイドバーの「印刷用紙」→「工程表（ご相談用）」で標準工程の紙を出せる（`app/papers/page.tsx`。第1回は今月から。何も保存しない）。ご相談用では、空の宛先・被相続人・期限・担当を手書き用の下線にする。紙面は案件の画面と共通の `components/schedule/SchedulePaper.tsx`
  - 場所は進捗タブの工程メモの上。工程メモと同じ枠（`components/schedule/FoldSection.tsx`）で、見出しを押すとその場で開く。別画面のボタンは置かない
  - 第1回は初回面談。画面・紙・工程メモとも `scheduleStepTitle` で「初回面談（資料集め）」の形にする
  - お打ち合わせは月1回、標準は5回。はじめの登録では第1回から第3回まで資料のご用意が続く。案件ごとに1〜10回で増減でき、順番も変えられる。時期の目安は新しい順番で付け直し、決定した日付は回と一緒に動く（前後が合わなくなれば時期の注意を出す）。保存すると工程メモも同じ順になり、完了日と備考は回に付いたまま残る
  - 会社としての標準工程は設定の「標準工程」で編集する（内容の追加・名前・並べ替え・標準に入れる印、お客様と当事務所の作業）。画面は「標準工程」と「必要に応じて」の2つのまとまりで見せ、つまみと上へ・下へは、まとまりの中で動かす（保存する並びは1つで、選択肢の順と標準工程の順を兼ねる）。削除・並べ替え・初期の内容に戻す・変更の取り消しは直後に取り消せる。名前の無い作業の欄は保存時に除き、直すところがあれば「保存」でその行を開く。工程表の「標準工程に戻す」でいつでもこの並びに戻せる（初回の月・宛先・発行日は残す。直後は取り消せる）
  - 標準工程の保存先は `ScheduleStandard`（全体で1行）。行が無いあいだは `lib/schedule-plan.ts` の `INITIAL_SCHEDULE_WORKS` を使う（「初期の内容に戻す」もこれ）。変えても保存済みの案件の工程表は動かない。ほかの画面が先に保存していれば 409 で止める
  - 各回の内容は設定に登録した内容から選び、お客様・当事務所の作業は印で選ぶ。候補に無いものは自由入力。内容を選び直すと作業も入れ替わるので、直後は「直前の内容に戻す」で取り消せる
  - 各回の時期は、目安を1つの欄で「前回の翌月」（第1回だけは「初回の月」）か初回の月から1年半分の月から選び（「前回の翌月」には何月になるかを添える）、お客様と決まったら「決定した日付」を入れる（`steps` の `decidedDate`）。次の回の日付は、工程表のすぐ上の「次の予定」からも入れられる（工程表の編集中の内容を直接直すので、保存は「変更を保存」1つ）。決定した日付があれば、お渡し用の紙・工程メモ・「次の予定」はその日で出し、後ろの回もそこから月1回で続く。標準工程に戻しても同じ回の日付は残す。以前の「日付を選ぶ」で保存した回は、開くときに目安の月と決定した日付に分ける
  - 保存先は `CaseSchedule`（案件1件に0か1件）。発行日は残さず毎回今日。表は案件本体と別だが、保存ボタンと離れるときの確認は1つにまとめる（`doSave` が工程表 → 案件の順に保存する）。ほかの画面が先に保存していれば 409 で止める
  - 刷る申告期限は画面と同じ `lib/deadline-utils.ts` の `getDeadlineDate`

### 報酬・見積・売上

- 見積額、報酬額、相続税額、遺産総額、紹介料率、紹介料額をコンパクトな入力欄で管理
- 立替金を日付、内容、金額、立替えた法人、メモのコンパクトな行形式で管理
  - 立替えた法人は社員台帳の会社（`/staff-directory/api/companies`）から選び、**略式名称**（`displayShortName`。台帳で空なら法人格の略記＝（税）○○）を写して保存する（台帳で名前が変わっても過去の明細は動かさない）。追加した行は直前の行の法人、最初の行はこの端末で選んでいる事務所を引き継ぐ
  - 法人が未指定の行はまとめて設定でき、日付が前後しているときは「日付順に並べ替え」が出る。印刷はチェックした行（「すべて選択」あり）
  - 印刷・Excel の列は `app/[id]/expense-columns.ts` 1か所。立替えた法人の列は、出す明細のどれかに入っているときだけ出す
  - 合計の下に法人ごとの小計（「うち 法人名」、空の行は「うち 未指定」）を画面・印刷・Excel に出す。2つ以上に分かれるときだけ
  - 請求書の立替金合計（`M43`・依頼票 `H15`）は法人を問わず全行の合計のまま
- 見積ベースと確定ベースの紹介料、手取りを別々に表示
- 紹介料額は率から自動計算し、必要な場合は手動上書き可能。自動・手動の状態をDBに保持
- 報酬計算パラメータ
  - 土地数（路線価）
  - 土地数（倍率）
  - 非上場株式数
  - 報酬計算上の相続人数（案件に紐付けた相続人数とは独立）
  - 特別業務報酬額（内容・金額を案件ごとに最大 2 行）
  - 値引額
- 概算報酬を `小計 + 特別業務報酬額合計 - 値引額 - 遺産整理業務分の値引額` で計算し、見積額または報酬額へ明示的に反映
- 遺産整理業務（行政書士法人からの請求）の報酬を相続税申告の報酬から値引く設定を案件ごとに持つ
  - 「遺産整理」タブのチェックで有効化。既定は遺産整理明細の合計と同額で、明細を足す・単価を直すと値引額も追従
  - 一部だけ値引く案件は金額を手入力すると、その案件だけ固定（「自動に戻す」で合計と同額へ戻す）。
    保持は `administrativeDiscountEnabled` / `administrativeDiscountAmount`（null = 自動）、解決は `lib/administrative-fee-calc.ts` の `resolveAdministrativeDiscount`
  - 画面・帳票では「値引額（遺産整理業務分）」と「値引額（その他）」を**別の行**で表示。片方だけの案件は従来どおり「値引額」の1行
- 特別業務報酬額は `CaseSpecialAddition` として正規化して保存
- 経営分析の見込売上は `受託`、`手続中`、`最終確認`、`申告済` の見積額を集計
- 経営分析の確定売上は `請求済`、`入金済` の確定報酬額を集計
- 社外紹介料は会社売上から控除し、社内紹介料は会社売上から控除しない
- 担当者別の個人集計では紹介料を控除した担当分と、社内紹介分を分けて表示

### 経営分析

- 売上（確定＋見積）、確定売上、見込売上、件数、紹介料内訳を表示
- 年度別の比較（売上・前年度差・件数・平均単価）とステータス内訳を新しい年度から表示。1年度だけ選んだときは、その年度を含む直近5年を並べ、「売上の見通し」のカードに前の年度との差を出す（前の年度の集計対象が0件なら出さない。確定・見込の差は、請求が進むと見込から確定へ移るだけなので出さない）
- 集計に使う金額が空の案件（確定は確定報酬額、見込は見積額）は0円で数え、確定・見込のカードに「金額未入力 N件」を出す。押すと一覧で対象案件を開く（`attention=amountMissing`。一覧の「対応待ち」のボタンには出さない）
- 対象（年度、年計表は基準月と部門）はタブのすぐ下の行で選ぶ。行の高さはどのタブも同じで、切り替えても下の中身がずれない
- 年計表の基準月をユーザーが選択可能（前月、翌月、当月への移動に対応）
- 基準月を含む過去24か月の月間売上・件数と、各月時点の直近12か月累計を表示
- 年計表は `入金済` かつ入金日入力済みの案件を、`paidDate`（入金日）の月で集計
- 入金の無い月は、月間の売上・件数を「—」で表示
- 年計表に「請求済・未入金」の件数と金額を表示（`computeUnpaid`）。基準月に関係なく、いま請求済の案件すべて。部門を選ぶと年計表と同じ付け方で分け、リンク先は担当者の部門で絞り込む
- 年計表の月をクリックすると、入金日と入金済ステータスで案件一覧を絞り込み。部門を選んでいるときは担当者の部門でも絞り込む（社内紹介分と「未設定」は絞り込めない）
- 部門・担当者タブ
  - 部門ごとの小計・構成比・延べ件数と全体の合計。部門名のクリックで担当者を開閉
  - 確定・見込・売上合計・延べ件数で並べ替え（多い順→少ない順→部署順、「未設定」は末尾）
  - 社内紹介分があるときだけ、担当分と社内紹介分の内訳を表示
  - 担当者クリックで案件一覧へ遷移（台帳に無い名前はリンクにしない）
- 紹介者タブ
  - 紹介会社ごとの紹介料合計
  - 会社内の支店小計
  - 見出しに紹介料合計と紹介のあった案件の件数を表示
  - 会社クリックで案件一覧へ遷移
- 対象年度は1年度・全期間をプルダウンで選び、「複数年度で比較」（部門・担当者と外部紹介者では「複数年度を合計」）で複数年度を選ぶ
- 集計ルールは各タブの一番下に置く

### マスタ管理

- 部署
- 担当者
- 会社
- 会社支店
- 社外紹介者
- 相続人マスタ
- 関係者マスタ
- 会社をほかの会社へまとめる（紹介元。部門・紹介者・案件の紹介元も移す）
- 有効/無効によるソフト削除
- 料金表・相続人・関係者は共通の一覧（`MasterListPage`・`hooks/use-master-list.ts`）。追加・変更・無効化は画面にためておき、
  「変更を保存」でまとめて保存する。未保存の件数を下の帯に出し、「取り消す」で最後に保存した内容へ戻す。
  保存が途中で失敗したら、失敗した行だけを未保存で残す（`lib/master-list-changes.ts`）
- 紹介元は1操作ごとにその場で保存する。左は選ぶだけ、名前の変更・まとめる・削除・部門の追加・選択肢に出すかは詳細側

### 相続人・関係者管理

- 案件ごとに相続人マスタ、関係者マスタから人物を紐付け
- 既存人物の検索、選択
- 新規人物のインライン作成
- 郵便番号から住所を自動補完
- 相続人は続柄、案件固有メモを `CaseHeir` に保持
- 関係者は案件固有メモを `CaseRelatedParty` に保持
- 相続人と関係者の人物入力フォームは共通部品を使い、氏名、電話番号、住所、メモの入力挙動を揃える
- 相続人と関係者は役割固有項目と管理画面が異なるため別マスタを維持し、同一マスタ内の案件紐付けは中間テーブルで管理

### CSV・Excel

- 案件 CSV エクスポート
- 案件 CSV インポート
- 未登録マスタの自動作成
- 同一 CSV 内の重複チェック
- 既存案件の自動更新判定
- Shift-JIS / CP932 フォールバック
- 見積書、請求書、請求書発行依頼票の Excel 出力
- 案件詳細の立替金を Excel 出力
  - A-C 列は 100px 相当、D 列は 200px 相当
  - 1 行目と 2 行目の間、合計行の上に A-D 列まで横罫線を出力
- テンプレートは `templates/` から読み込み、Docker では `/app/templates` に読み取り専用マウント
  - 見積書と請求書は `estimate_template.xlsx` を共用、請求書発行依頼票は `invoice_request_template.xlsx`（詳細は `templates/README.md`）
  - **テンプレート本体は Git 管理下**（作業中の控え `*控え*.xlsx` だけ除外）。欄割りはコード側の転記セルと対なので、
    テンプレートを直したらコードと同じコミットに入れる。新しい PC では `git clone` でそのまま揃う。
    ファイルが無い種類は帳票出力ができない
- `estimate_template.xlsx` への主な転記セル:
  - 土地数（路線価）: `K27`
  - 土地数（倍率）: `K28`
  - 非上場株式数: `K30`
  - 報酬計算上の相続人数: `J32`
  - 特別業務報酬額の内容: `B35`, `B36`（半角スペース 4 つで字下げ、MS 明朝 9pt 太字）
  - 特別業務報酬額の金額: `M35`, `M36`
  - 値引額（遺産整理業務分）: `B38` / `M38`（マイナス値。値引きが片方だけの案件は行ごと非表示）
  - 値引額（その他）: `B39` / `M39`（マイナス値。値引きが片方だけなら見出しは `値　　引　　額`）
  - 立替金合計: `M43`（請求書のみ。見積書では上書きしない）
  - 小計 `M37`・差引額 `M40`・消費税 `M41`・報酬額合計 `M42`・御見積額 `M44` はテンプレート側の数式を保持するため上書きしない
  - 値引きの2行は `fillDiscountRows` が埋める。テンプレートの行構成が古いと `TEMPLATE_LAYOUT_OUTDATED` でエラーにして差し替えを促す（`assertEstimateLayout`）
- 請求書出力時は `B43` を ` ４．立替金費用（戸籍謄本・不動産登記事項閲覧・残高証明書発行手数料等）` に置き換え、MS 明朝 10pt 太字に設定
- 見積書は案件詳細の「見積書」欄の数字、請求書と請求書発行依頼票は「請求書」欄の数字を基準に出力
- 立替金は請求書と請求書発行依頼票にのみ転記

### バックアップと復元（画面）

- JSON 形式で業務データの全テーブル（遺産整理の料金表・明細、工程表（お客様用）、標準工程を含む）をバックアップ。対象外は社員台帳の同期記録（`StaffDirectorySyncRun`）だけ
- BOM 付き UTF-8 で出力
- 復元前に、ファイルの中身のテーブル別の件数を出す
- トランザクション内で全削除、再挿入、シーケンスリセット
- 古いバックアップ形式への互換対応。遺産整理の料金表・明細を含まない旧形式（2026-11 より前）は、料金表を今の内容のまま残し、明細は同じ番号の案件があるものだけ残す。工程表を含まない旧形式（2026-12-26 より前）も、今の工程表のうち同じ番号の案件があるものだけ残す。標準工程を含まない旧形式は、今の標準工程をそのまま残す。削除した案件の控えは履歴と組なので、含まない旧形式では空になる
- テーブルを足したら `web/src/types/backup.ts` の `BACKUP_TABLES` と `backup-service.ts` の `TABLE_DEFS` にも足す（`backup-service.test.ts` が schema のモデル・列との食い違いで落ちる）

### 操作説明書（画面内）

- メニューの「使い方」→ `/itcm/help`。利用者向けの手順書を画面の中に置いてある（目次＋15節）
- 本文は `web/src/app/help/help-content.ts` の節の配列（小見出し・段落・箇条書き・手順・表・注意の6種）で、
  `page.tsx` はそれを `.map()` で描くだけ。文章の直しはこの1ファイルで済む（Markdown パーサは入れない）
- 「印刷」ボタン（`window.print()`）で A4 縦に通しで出る。印刷時はヘッダー（狭い画面）・サイドバー・目次・印刷ボタンを落とす
  （`globals.css` の `@media print`。`.help-doc` の中だけに閉じてあるので他の画面の印刷には効かない）
- `help-content.test.ts` が目次と節の `id` の1対1（番号の欠番、本文から案内している節の題名、表の列数、空セル、key の重複）を見る
- **本文には報酬の単価・期限の計算・上限などの数字がそのまま書いてある**。計算を変えたら本文も直すこと
- 書いてよいのはコードと画面で確かめた事実だけ。リポジトリは公開なので実在の顧客名・住所・金額は書かない

## バックアップと復元

共通のバックアップ手順と復元前の確認は [docker/RESTORE.md](../../docker/RESTORE.md) を参照してください。

- **全体バックアップに入るもの**: DB の `pg_dump`（`itcm-postgres`）・Excel テンプレート（`templates/`。
  Git にもあるが、本番 PC で差し替えた版を拾うため控えを取る）・`.env`（`backup.sh` の `PG_TARGETS` / `BIND_TARGETS` / `SETTINGS_TARGETS`）
- **戻す**: `docker/scripts/manage.sh restore inheritance-case-management <バックアップ>`（`itcm` でも指定できます）。
  - テンプレートは上書きで重ねる（バックアップに無いファイルは消さない）。`.env` は無いときだけ置く
- **画面からの別の経路**: 設定 → バックアップ（上の JSON。手元への控え・別の環境への持ち出し用）

## 技術スタック

| 分類 | 内容 |
| --- | --- |
| フレームワーク | Next.js 16.4.6（App Router、本番は standalone） |
| UI | React 19.2.3, Tailwind CSS v4 |
| 言語 | TypeScript 5.9.3 |
| API | Next.js API Routes |
| DB | PostgreSQL 16 |
| ORM | Prisma 6.19.3 |
| バリデーション | Zod 3.24 |
| データ取得 | TanStack Query 5 |
| テーブル | TanStack Table 8 |
| DnD | dnd-kit |
| グラフ | Recharts |
| Excel | exceljs, xlsx-js-style |
| 印刷・PDF | ブラウザーの印刷（`@media print`） |
| アイコン | lucide-react |
| テスト | Vitest 3 |
| 実行環境 | Docker, Docker Compose |

## ディレクトリ構成

```text
inheritance-case-management/
├── ER_DIAGRAM.md                    # Prismaスキーマに対応するER図
├── docker-compose.yml
├── docker-compose.prod.yml
├── templates/                       # 帳票テンプレート
└── web/
    ├── prisma/
    │   ├── schema.prisma
    │   └── migrations/
    └── src/
        ├── app/                     # Next.js App Router
        │   ├── page.tsx             # 案件一覧
        │   ├── new/                 # 新規登録
        │   ├── [id]/                # 案件詳細
        │   ├── analytics/           # 経営分析
        │   ├── settings/            # 設定
        │   ├── papers/              # 印刷用紙（お名前が空欄の紙）
        │   ├── help/                # 操作説明書（本文は help-content.ts）
        │   └── api/                 # API Routes
        ├── components/              # UI、一覧、CSV取込など
        │   ├── print/               # 初回面談シート、紙に載せる会社名
        │   └── schedule/            # 工程表の紙面、工程の行と開閉枠（3画面共通）
        ├── hooks/                   # React hooks
        ├── lib/                     # APIクライアント、サービス、集計、CSV/Excel
        └── types/                   # 型、定数、バリデーション
```

### 案件詳細画面の主な分割

`web/src/app/[id]/` は、案件編集フォーム本体を薄く保つため、入力領域ごとに責務を分けています。

| ファイル | 役割 |
| --- | --- |
| `edit-case-form.tsx` | 案件編集画面の組み立て、保存、未保存変更、帳票モーダル |
| `case-detail-tabs.ts` | タブの定義（タブ→区分、区分の id、`?tab=` の読み書き） |
| `CaseTabNavigation.tsx` | タブの見出し（区分名だけ・幅をそろえた1行・矢印キー操作） |
| `edit-case-form-utils.ts` | API payload 変換、派生値計算、保存前チェック補助 |
| `use-edit-case-masters.ts` | 担当者、紹介元、相続人、関係者マスタの取得 |
| `case-form-draft.ts` | 入力途中の下書き（sessionStorage） |
| `CaseWorkspaceSummary.tsx`, `case-workspace-utils.ts` | 入力不足の項目のまとめ、最近・お気に入りへの記録 |
| `BasicInfoSection.tsx`, `CaseDetailHeader.tsx` | 「基本」タブの入力欄、画面上端の見出し |
| `CaseBrowseNavigation.tsx` | 一覧の並びで前後の案件へ移動 |
| `CaseDuplicateCheck.tsx` | 新規登録時の既存案件との重複チェック（照合は `lib/case-duplicates.ts`） |
| `FinancialSection.tsx` | 報酬情報の枠 |
| `FinancialEstimatePanel.tsx` | 報酬計算、特別業務報酬額、見積額/報酬額への反映 |
| `FinancialRevenuePanel.tsx` | 紹介料率、見積書/請求書別の紹介料と手取り |
| `FeeSnapshotDisplay.tsx` | 前回計算根拠の表示 |
| `ProgressEditor.tsx` | 進捗管理の組み立て |
| `ProgressStatusSummary.tsx` | 進み具合、受託、対応状況、関連日付 |
| `status-milestones.ts` | ステータスを選んだときの節目の日付（埋める・消す・戻す） |
| `NextPlanCard.tsx` | 「次の予定」の枠（決定した日付、今日完了） |
| `ScheduleSection.tsx` | 工程表（お客様用）の入力と印刷（計算は `lib/schedule-plan.ts`） |
| `ProgressStepRow.tsx` | 工程メモの1行（行の開閉は共通の `components/schedule/EditableRow.tsx`） |
| `CasePersonForm.tsx` | 相続人/関係者で共通の人物入力フォーム |
| `HeirListEditor.tsx`, `RelatedPartyListEditor.tsx` | 案件内の相続人/関係者の紐付け編集 |
| `AdministrativeFeeEditor.tsx`, `ExpenseEditor.tsx` | 遺産整理業務の明細、立替金の明細 |
| `DocumentExportModal.tsx` | 見積書・請求書・依頼票の出力（宛先、プレビュー、確認） |
| `AuditLogSection.tsx` | 変更履歴（1件ごとの見せ方は `components/AuditLogList.tsx`。設定の「削除した案件」と共通） |

## 起動と管理

| | |
| --- | --- |
| URL | `http://localhost/itcm/`（ゲートウェイ経由）/ `http://localhost:3020/itcm/`（直接） |
| コンテナ | `itcm-frontend`（サービス名 `itcm-web`）/ `itcm-postgres` |
| ポート | 3020（画面）/ 3022（DB）。どちらも `127.0.0.1` だけで待ち受ける |
| DB のボリューム | `inheritance-case-management_postgres_data` |

**起動・再ビルドは `manage.sh` から行う**（リポジトリのルート `tax_apps/` から Git Bash で叩く。
`docker\scripts\manage.bat` は同じものを cmd から呼ぶ補助）。

```bash
# 起動（dev）
docker/scripts/manage.sh start inheritance-case-management

# 本番モードへ切り替えて起動
docker/scripts/manage.sh start --prod inheritance-case-management

# 再ビルド（いま動いているモードを踏襲する）
docker/scripts/manage.sh build inheritance-case-management

# 編集しながら開発する間、別ターミナルで開いておく（フォアグラウンド。dev のときだけ）
docker/scripts/manage.sh watch inheritance-case-management

# ログ
docker/scripts/manage.sh logs inheritance-case-management

# テスト（型検査 + vitest）
docker/scripts/manage.sh test inheritance-case-management
```

- 稼働モードは `docker/logs/app-modes/inheritance-case-management` で確認できます。起動・切替は [ルートREADMEの共通ルール](../../README.md#ai-が守ること)を参照してください。
- `.env` が要る（`POSTGRES_PASSWORD` が無いと compose が止まる）。無ければ `.env.example` から作る。
  `.env` は夜間バックアップに入っている。本番の entrypoint はパスワードの強さを見ないので、
  既定のままにしないこと
- **`docker compose down -v` は叩かない**（DB のボリュームごと消える）。止めるのは `manage.sh stop`
- 起動のたびに entrypoint が `prisma migrate deploy` を流す（DB が上がるまで最大30回待つ）。
  手で流す必要は無い
- health は `/itcm/api/health`（DB に `SELECT 1` を投げ、繋がらなければ 503）

### 本番

- `docker-compose.prod.yml` は `target: runner`（Next の standalone）。メモリ上限は 512M、
  ヒープは `--max-old-space-size=256`
- **本番ではどの変更も `manage.sh build` しないと入らない**（`watch` は dev 専用）
- `templates/` は本番でも読み取り専用の bind mount（`volumes: !override` で base の他のマウントは落とす）
- 本番イメージには `npx prisma` も `tsx` も無い。Prisma CLI は `/app/prisma-cli` に隔離して同梱し、
  entrypoint はそれを直接叩く

## 変更反映の目安（dev）

dev でも **ソースは bind mount していません**。イメージ同梱物で動作し、編集内容は `docker compose watch` で同期します（上の `manage.sh watch`）。

| 変更内容 | dev |
| --- | --- |
| `web/src/` | watch 起動中なら sync（約8秒で反映） |
| `web/public/` | watch 起動中なら sync |
| `web/prisma/` | watch が rebuild（Prisma Client 再生成のため） |
| `templates/` | コンテナへ読み取り専用マウント（bind mount のまま）。次の帳票出力から効く |
| `web/package.json`, `web/package-lock.json`, `web/next.config.ts` | watch が rebuild |
| `Dockerfile`, `docker-compose.yml` | `manage.sh build`（compose だけなら `manage.sh apply`） |

> **watch を止めている間の変更は同期されません。** compose watch は起動後の変更しか拾わず、初期同期を行わないためです。その場合は `manage.sh build inheritance-case-management` でイメージに取り込んでください。

### bind mount をやめた理由

Docker Desktop for Windows の bind mount（Windows→WSL2）は起動直後の `scandir` が `EFAULT` を返すことがあります。Next.js の dev サーバはルート表を watchpack の初期スキャン結果から組み立てるため、スキャンに失敗したディレクトリ配下のルートが警告1行だけ残して丸ごと欠落し、`✓ Ready` の表示のまま 404 を返し続けます（このコンテナでは `/app/src/app/api` ごと失敗した記録が残っていました＝API全滅）。`/api/health` は無傷なので healthcheck も healthy のままです。

- 代償として inotify が発火しないため、`WATCHPACK_POLLING=true`（compose）と `watchOptions.pollIntervalMs`（`web/next.config.ts`）の**両方**が必要です。
- 再発時に静かに壊れないよう、開発モードでは `web/docker-entrypoint.sh` が `Watchpack Error (initial scan)` を検知するとコンテナを落とし、`restart: unless-stopped` で再起動します。
- `templates/` はビルドコンテキスト（`./web`）の外にあるためイメージに焼けず、bind mount のまま残しています。Next のルートスキャン対象外なので上記の問題は起きません。

## テスト・品質チェック

`npm test` は `npm run typecheck && vitest run`。`manage.sh test` は**稼働中のコンテナの中で**回す
（`TEST_TARGETS` の `inheritance-case-management:itcm-frontend:npm test`）。同じものが
`.github/workflows/ci.yml` の matrix にもある（`dir: apps/inheritance-case-management/web`）。

- 本番イメージには vitest が無いので、**本番モードの間は使い捨ての
  `inheritance-case-management-test`（`profiles: ["test"]`）で回る**。dev ステージを
  別のタグ（`image: inheritance-case-management-test`）で作り、`src` はホストのものを読み取り専用で被せる
  （`.dockerignore` が `*.test.ts` をイメージから外すため）
  - **entrypoint は空にしてある**。dev の entrypoint は起動のたびに `prisma migrate deploy` を流すので、
    そのままだとテストを回すたびに稼働中の DB へマイグレーションが当たる。`tax-apps-network` にも
    繋いでいないので `itcm-postgres` へは届かない（テストは DB を使わない）
- `docker compose run --rm itcm-web …` で回さないこと。本体のサービスは `image:` を持たないので
  dev と本番が同じイメージ名を共有し、本番の間は runner のイメージで走る（tsc も vitest も無い）うえ、
  dev のイメージを作り直すと次の `apply` / `recover` が本番コンテナをそれで作り直す

lint などは dev で動いているコンテナの中で叩く:

```bash
docker exec itcm-frontend npm run lint
docker exec itcm-frontend npx prisma validate
docker exec itcm-frontend npm run db:verify-normalization
```

## Prisma 運用ルール

スキーマ変更は必ずマイグレーションファイル経由で行います。`prisma db push` は使いません。
マイグレーションを作るのは dev のコンテナの中だけ（本番イメージに `npx prisma` は無い）。

```bash
# 1. web/prisma/schema.prisma を変更
# 2. dev のコンテナ内で SQL だけ作る（--create-only は DB に適用しない）
docker exec -it itcm-frontend npx prisma migrate dev --create-only --name <change-name>

# 3. 生成された SQL を確認して、migration ファイルをコミット
# 4. manage.sh build で取り込む（起動時の migrate deploy が流す）
```

`--create-only` を外した `migrate dev` は、履歴とずれていると DB のリセットを持ちかけてくる。
顧客データの入った DB に対して叩かないこと。

禁止事項:

| 操作 | 理由 |
| --- | --- |
| `prisma db push` | マイグレーション履歴に残らず、他環境で不整合が起きる |
| `prisma migrate reset` | DB の中身が全部消える |
| 適用済み migration の削除 | 本番/共有環境の履歴と合わなくなる |
| 生成後 migration SQL の不用意な手編集 | checksum 不一致の原因になる |

DB は空のボリュームを `POSTGRES_INITDB_ARGS` で照合順序 `C` に初期化する。既存のボリュームを移すのは
`manage.sh collation inheritance-case-management --yes`（手順書は `docker/COLLATION-MIGRATION.md`。この開発 PC は移行済み）。

## 日付の扱い

`YYYY-MM-DD` の「今日」は置き場所ごとに使う関数が決まっています。`new Date().toISOString()` が返すのは **UTC の日付** なので、先頭10文字をそのまま取ると日本時間の 00:00〜09:00 だけ前日になります（帳票の発行日・立替金の日付などが実際に1日ずれていました）。

| 場所 | 使うもの |
| --- | --- |
| ブラウザ（画面の既定値、ダウンロードするファイル名） | `lib/date-utils.ts` の `todayIsoDate()` |
| サーバ（route handler / service） | `lib/services/case-date-utils.ts` の `todayDate()` |

サーバ側がローカル日付でよいのは、compose で `TZ: Asia/Tokyo` を渡しているためです。

`@db.Date` の列は UTC 0時で保存する約束なので、DB との出し入れの変換（`lib/prisma-includes.ts` の `toDate` / `toDateStr`）と、その値どうしの日付計算（`components/cases/FilterBar.tsx`）は UTC のままで正しく、ローカル日付に変えると逆にずれます。

## 主要 API

| API | 概要 |
| --- | --- |
| `GET /itcm/api/health` | ヘルスチェック（DB に繋がらなければ 503、ログに `[health] DB に接続できません:`） |
| `/itcm/api/cases` | 案件一覧、作成 |
| `/itcm/api/cases/[id]` | 案件詳細、更新、削除 |
| `/itcm/api/cases/[id]/schedule` | 工程表（お客様用）の取得、保存 |
| `/itcm/api/schedule-standard` | 会社の標準工程の取得、保存 |
| `/itcm/api/cases/bulk-upsert` | CSV取込用の一括作成/更新 |
| `/itcm/api/cases/bulk-delete` | 選んだ案件（最大200件）の一括削除 |
| `GET /itcm/api/cases/duplicates` | 被相続人の氏名・フリガナで既存案件を照合（上位10件と総数） |
| `GET /itcm/api/cases/kpi` | 一覧の KPI カード |
| `GET /itcm/api/cases/analytics` | 経営分析の集計 |
| `GET /itcm/api/audit-logs/[id]` | 案件の監査ログ |
| `GET /itcm/api/audit-logs/deleted` | 削除した案件の一覧（削除の履歴から作る） |
| `GET /itcm/api/audit-logs/deleted/[logId]` | 削除した案件1件の監査ログ（`logId` は削除の履歴の番号） |
| `DELETE /itcm/api/audit-logs/deleted/[logId]` | 削除した案件の控えと監査ログを完全に消す（元に戻せない） |
| `POST /itcm/api/audit-logs/deleted/[logId]/restore` | 削除した案件を元に戻す（戻した案件の番号を返す） |
| `/itcm/api/assignees` | 担当者 |
| `/itcm/api/departments` | 部署 |
| `/itcm/api/companies` | 会社 |
| `POST /itcm/api/companies/merge` | 会社をほかの会社へまとめる |
| `/itcm/api/company-branches` | 会社支店 |
| `/itcm/api/referrers` | 社外紹介者 |
| `/itcm/api/heir-persons` | 相続人マスタ（`[id]/cases` で紐付いた案件） |
| `/itcm/api/related-party-persons` | 関係者マスタ |
| `/itcm/api/backup` | JSONバックアップ |
| `/itcm/api/administrative-fee-items` | 遺産整理業務の料金表 |
| `/itcm/api/staff-directory` | 社員台帳の写しの状況（GET は記録を読むだけ）、写し直し（POST。台帳からの知らせと「今すぐ読み直す」） |
| `GET /itcm/api/staff-directory/workload` | 社員台帳が読む、台帳ID ごとの担当・社内紹介の件数（読むだけ・氏名は返さない）。「進行中」は `CLOSED_STATUSES`（見送り・入金済）を除いた数で、一覧の「終了案件を除外」と同じ定義（`src/types/constants.ts` の1か所を変えれば両方変わる） |
| `/itcm/api/backup/restore` | JSONからの復元 |
| `GET /itcm/api/templates` | テンプレートの有無と中身（`type=estimate` / `invoice` / `invoice-request`） |
| `/itcm/api/templates/generate` | 帳票生成 |

## データモデル概要

| モデル | 役割 |
| --- | --- |
| `InheritanceCase` | 案件本体 |
| `CaseProgress` | 案件の進捗工程 |
| `CaseExpense` | 立替金 |
| `AdministrativeFeeItem` | 遺産整理業務の料金表（マスタ） |
| `CaseAdministrativeFee` | 案件ごとの遺産整理業務の明細 |
| `CaseSchedule` | 案件ごとの工程表（お客様用） |
| `ScheduleStandard` | 会社の標準工程（全体で1行） |
| `CaseSpecialAddition` | 特別業務報酬額 |
| `CaseHeir` | 案件と相続人マスタの紐付け |
| `CaseRelatedParty` | 案件と関係者マスタの紐付け |
| `HeirPerson` | 相続人マスタ |
| `RelatedPartyPerson` | 関係者マスタ |
| `Assignee` | 担当者、社内紹介者 |
| `Department` | 担当者の部署 |
| `Company` | 紹介会社 |
| `CompanyBranch` | 紹介会社の部門 |
| `Referrer` | 社外紹介者 |
| `AuditLog` | 監査ログ |
| `DeletedCase` | 削除した案件の中身の控え（元に戻すときに使う） |
| `StaffDirectorySyncRun` | 社員台帳からの写しの記録（直近20回と最後に成功した回。バックアップの対象外） |

詳細な属性、カーディナリティ、削除ルールは [データベースER図](ER_DIAGRAM.md) を参照してください。

正規化上の方針:

- `feeCalculationHeirCount`は報酬計算用の業務値として、実際の`CaseHeir`件数と明確に分離
- 紹介料金額は非NULLとし、自動計算値と手動上書きをフラグで区別
- 案件ステータスと受託日・申告日・請求日・入金日の対応をDB制約とAPI保存処理の両方で保証
- 同じ案件に同じ工程（`CaseProgress.stepId`）は1行だけ（一意制約とAPIの入力検証）
- 制約より前のバックアップは、復元時に`backup-integrity.ts`が制約に合う形へ直す（行は消さない）
- `HeirPerson`と`RelatedPartyPerson`は役割固有項目を持つため、意図的に別マスタとして管理

主な関連:

- `InheritanceCase.assigneeId` -> `Assignee`
- `InheritanceCase.internalReferrerId` -> `Assignee`
- `InheritanceCase.referrerId` -> `Referrer`
- `Assignee.departmentId` -> `Department`
- `Referrer.companyId` -> `Company`
- `Referrer.(branchId, companyId)` -> `CompanyBranch.(id, companyId)`（別の会社の部門は指せない。紹介者が残っている部門は消せない）
- `CaseHeir.personId` -> `HeirPerson`
- `CaseRelatedParty.personId` -> `RelatedPartyPerson`
- `CaseExpense.caseId` -> `InheritanceCase`
- `CaseAdministrativeFee.caseId` -> `InheritanceCase`
- `CaseAdministrativeFee.feeItemId` -> `AdministrativeFeeItem`（料金表の行を消しても明細は残る＝`SetNull`）
- `CaseSchedule.caseId` -> `InheritanceCase`（1対1）
- `CaseSpecialAddition.caseId` -> `InheritanceCase`

## 関連ファイル

| ファイル | 役割 |
| --- | --- |
| `web/src/app/[id]/edit-case-form.tsx` | 案件編集画面の組み立て |
| `web/src/app/[id]/edit-case-form-utils.ts` | 案件編集の payload 変換、派生値、保存前チェック |
| `web/src/app/[id]/Financial*.tsx` | 報酬情報、報酬計算、紹介料/売上表示 |
| `web/src/app/[id]/Progress*.tsx` | 進捗ステータス、工程メモ |
| `web/src/lib/schedule-plan.ts`, `next-plan.ts`, `progress-utils.ts` | 工程表の計算、次の予定の判定、工程表から工程メモへの写し |
| `web/src/lib/services/case-service.ts` | 案件取得、更新、検索条件構築 |
| `web/src/lib/analytics/` | 経営分析の計算、集計 |
| `web/src/lib/import/` | CSV取込、検証、マスタ解決 |
| `web/src/lib/export-csv.ts` | CSV出力 |
| `web/src/lib/services/template-service.ts` | Excel帳票生成 |
| `web/src/lib/services/backup-service.ts` | バックアップ、リストア |
| `web/src/app/help/help-content.ts` | 操作説明書の本文（節の配列。画面はこれを描くだけ） |
| `web/src/types/constants.ts` | ステータス、フィルター、選択肢定義 |
| `web/src/types/validation.ts` | Zodスキーマ |
| `web/prisma/schema.prisma` | DBスキーマ |
| `ER_DIAGRAM.md` | Prismaスキーマに対応するER図、関連、削除ルール |

## ライセンス

(C) 2026 税理士法人マスエージェント
