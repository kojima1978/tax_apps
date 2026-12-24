import type { HelpSection } from '../shared/help-doc/helpDoc';
import { CASE_TABS } from './case-tabs';
import { CHECK_SHEET_TITLE } from './check-sheet';
import { LEVELS, type CaseTab, type CheckLevel } from './checks';
import { PRINTS, type PrintKind } from './prints';
import { WORKSHEET_TITLE } from './worksheet';

/** 「使い方」の本文。画面・印刷物・確認の段階の名前は、画面と同じ定義から作る */

const TAB_USE: Record<CaseTab, string> = {
  family: '遺言者とご家族を入れます。相続人・法定相続分・遺留分の割合は自動で出ます。',
  assets: '財産・債務・過去の贈与を入れます。財産は種類ごとにまとまり、件数と小計が出ます。',
  proposal: 'お客様に、分け方の種類を並べて見せます。選んだ案は「③ 分け方」へ移せます。',
  worksheet: 'お客様と財産の一覧を見ながら、だれに・どれだけ・どのように渡すかを決めます。預貯金は割合のほか、金額と「残り」でも分けられます。',
  allocation: '渡す相手を表で整えます。預貯金は「1,000万円は長男、残りは次男」のように金額でも分けられます。予備の受取人、遺言執行者、付言事項なども決めます。',
  check: '直すところと、相談することの一覧です。遺留分の試算も見られます。',
  draft: '文案を確かめ、条ごとに手直しして、印刷か Word で出します。',
};
const LEVEL_USE: Record<CheckLevel, string> = {
  fix: '入力の抜けや、割合の合計が合わないところです。印刷の前に直します。',
  consult: 'お客様の考えを聞いて決めることです。決めたうえで、そのままにすることもあります。',
  expert: '公証人・弁護士などに確かめることです。事務所だけで判断しません。',
};
const PRINT_USE: Record<PrintKind, string> = {
  summary: 'お客様に、遺言の中身を1枚で説明するとき',
  holograph: 'お客様が本文を手書きするときの見本。署名しても遺言書にはなりません',
  inventory: '自筆の遺言書に添えるとき。すべてのページに、本人が署名・押印します',
  notarial: '公証役場へ相談するとき',
};
const label = (tab: CaseTab) => CASE_TABS.find((entry) => entry.tab === tab)!.label;

export const HELP_LEAD = '聞き取りから文案の印刷までの進め方です。左の手順を上から順に進めると、遺言の案ができます。';

export const HELP_SECTIONS: HelpSection[] = [
  {
    id: 'start', title: '1. はじめに', summary: 'できることと、先に知っておくこと',
    blocks: [
      { kind: 'paragraph', text: '「だれに・何を・どう渡すか」を1か所に入れると、遺言の文案、遺留分の試算、確認することの一覧、印刷物ができます。' },
      { kind: 'note', text: '出来上がるのは検討用の資料と下書きです。完成した遺言書ではありません。文案は、公証人・弁護士などの専門家が確定します。' },
      { kind: 'note', text: '定型文の確認が済むまでは、実際のお客様の情報を入れないでください。' },
    ],
  },
  {
    id: 'flow', title: '2. 作業の流れ', summary: '案件を作ってから印刷するまで',
    blocks: [
      { kind: 'steps', items: [
        '右上の「操作者」で、自分の名前を選びます。印刷の控えに残ります。',
        '「案件一覧」で新しい案件を作ります。',
        '左の手順を上から順に進めます。前の画面へは、いつでも戻れます。',
        `「${label('check')}」で「${LEVELS.fix}」を無くし、お客様や専門家に確かめることを片付けます。`,
        `「${label('draft')}」で文案を確かめて、印刷するか Word で書き出します。`,
      ] },
      { kind: 'table', caption: '画面ごとにすること', headers: ['画面', 'すること'], rows: CASE_TABS.map((entry) => [entry.label, TAB_USE[entry.tab]]) },
      { kind: 'paragraph', text: '長い画面は、上のボタンで区分を切り替えます。「直す 2」のような印は、その区分に直すところが残っているという意味です。' },
    ],
  },
  {
    id: 'meeting', title: '3. お客様との面談', summary: '画面を見せながら決める',
    blocks: [
      { kind: 'list', items: [
        `分け方の希望がまだ無いお客様には、「${label('proposal')}」から始めます。分け方を並べて、だれがいくら受け取るかを比べられます。`,
        `財産を1つずつ相談するときは、「${label('worksheet')}」を使います。名前を押すと渡す人が決まり、お一人ごとの合計がすぐに変わります。`,
        'どちらの画面も「画面いっぱいに見せる」で、手順やほかの案件の情報を隠せます。',
        '財産が多いときは、「表に出す財産」で種類ごと、または決めていないものだけを出します。',
        '「ご家族へ伝えたいこと」には例文があります。お客様に見せて、近いものを選んでもらえます。',
        `紙で進めるときは、「書き込み用を印刷」で${WORKSHEET_TITLE}を刷ります。`,
      ] },
      { kind: 'paragraph', text: `「${label('worksheet')}」と「${label('allocation')}」は、同じ内容を別の見せ方で出しています。どちらで決めても、もう一方に入ります。` },
    ],
  },
  {
    id: 'check', title: '4. 確認', summary: '直すところと、お客様に確かめること',
    blocks: [
      { kind: 'table', headers: ['段階', '意味'], rows: (Object.keys(LEVELS) as CheckLevel[]).map((level) => [LEVELS[level], LEVEL_USE[level]]) },
      { kind: 'list', items: [
        '「欄へ移る」を押すと、直す欄が開きます。',
        `「確認用の紙を印刷する」で、お客様と書類を見ながら使う「${CHECK_SHEET_TITLE}」を刷れます。チェック欄と書き込み欄が付いています。`,
        '遺留分の試算は、入れた評価額をもとにした目安です。評価額が空の財産があると計算しません。',
      ] },
    ],
  },
  {
    id: 'output', title: '5. 文案・印刷・Word', summary: '手直しして、印刷物を出す',
    blocks: [
      { kind: 'table', caption: '印刷物の使い分け', headers: ['印刷物', '使うとき'], rows: (Object.keys(PRINTS) as PrintKind[]).map((kind) => [PRINTS[kind].label, PRINT_USE[kind]]) },
      { kind: 'list', items: [
        '文を直すときは「条の手直し」を使います。元に戻すときは「組み立て直す」を押します。',
        '手直しした後に分け方などを変えると、「入力が変わりました」と出ます。手直しした文は自動では変わらないので、見比べて直してください。',
        '印刷か Word で出すと、そのときの内容が「印刷の控え」に残ります。',
        'Word で直した内容は、このアプリには戻りません。',
      ] },
    ],
  },
  {
    id: 'ai', title: '6. AIに校正を頼む', summary: '社内で使っている AI に貼り付ける',
    blocks: [
      { kind: 'steps', items: [
        `「${label('draft')}」の「AIに校正を頼む」を開きます。`,
        '「依頼文をコピー」を押し、社内で使っている AI に貼り付けます。',
        '返ってきた指摘を読み、直すと決めたところだけ「条の手直し」で直します。',
      ] },
      { kind: 'note', text: 'このアプリから AI へは何も送りません。氏名や口座番号などは、はじめから仮の名前に置き換えてあります。金融機関名や会社名などは残ることがあるので、貼り付ける前に文を確かめてください。' },
    ],
  },
  {
    id: 'keep', title: '7. 保存と、困ったとき', summary: '自動保存・ゴミ箱・書き出し',
    blocks: [
      { kind: 'list', items: [
        '入力は自動で保存します。',
        'ほかの人が同じ案件を先に保存していたときは、保存を止めて知らせます。画面の案内に従って読み直してください。',
        '案件を消すと、ゴミ箱に入ります。ゴミ箱から元に戻せます。',
        '画面が古いままのときは、Ctrl キーと F5 キーを同時に押すと新しくなります。',
      ] },
      { kind: 'note', text: '案件一覧の「JSON から戻す」は、いまの案件・定型文・印刷の控えをすべて置き換えます。1件だけを戻すことはできません。' },
    ],
  },
];
