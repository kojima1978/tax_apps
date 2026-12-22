import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronDown, FileUp, ListChecks, Printer, Search } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { Breadcrumb } from '../components/Layout';

type Topic = {
  id: string;
  title: string;
  steps: string[];
  note?: string;
  link?: { label: string; to: string; inCase?: boolean };
};

const groups: { title: string; icon: typeof FileUp; topics: Topic[] }[] = [
  {
    title: '案件作成・取込',
    icon: FileUp,
    topics: [
      {
        id: 'start', title: '新しい案件を作る',
        steps: [
          '案件一覧で「新規案件作成」を押し、案件名と担当者を確認して「作成する」を押します。',
          '通帳の形式に合わせて「CSV・Excelから」「通帳PDFから」「画面で入力」のいずれかを選びます。',
          '取込後は「概要」で基準日（相続開始日）を設定し、分析対象期間を確認します。設定すると「概要」の下に「相続税の検討」が出ます。',
        ],
        link: { label: '新規案件を作る', to: '/?new=1' },
      },
      {
        id: 'import', title: 'CSV・Excelを取り込む',
        steps: [
          '新しい案件では「ファイルを取り込む」、追加するときは案件のメニューの「データを追加」から「通帳データの取込」を選びます。',
          '「CSV・Excel」でファイルを選び、「口座の確認へ」を押します。既存口座を選ぶか、口座番号を入力します。',
          '「取込内容の確認へ」で日付、金額、残高、重複を確認します。不要な行は「対象外」を選びます。「元に戻す」で解除できます。予定件数を確認して取り込みます。',
        ],
        note: 'ファイル選択画面の「CSVひな形をダウンロード」で記入例を確認できます。',
        link: { label: '取込画面を開く', to: '/import', inCase: true },
      },
      {
        id: 'pdf', title: '通帳PDFをAIで読み取る',
        steps: [
          '取込画面で「PDFをAIで処理」を選びます。外部AIに送信できる資料か確認し、文字認識の依頼文とPDFを渡します。',
          '返されたCSVを元の通帳と照合し、日付・摘要・金額・残高の誤りを修正します。修正した表と分類の依頼文をAIに渡します。',
          '「2. 分類」でAIの回答を貼り付け、「口座の確認へ」から取込内容を確認します。',
        ],
        note: '平成と令和をまたぐ通帳は「平成・令和が混在」を選んで指示文をコピーします。元号が分からない日付は取込時に確認します。',
        link: { label: 'PDFの処理手順を開く', to: '/import#import-format-guide', inCase: true },
      },
      {
        id: 'ai-review', title: '分類の変更履歴を出力し、AIの依頼文を改善する',
        steps: [
          'PDFをAIで処理した場合は、口座確認で「AIが分類したCSVです」が選択されます。外部で分類したCSVでは手動で選択します。',
          '通常どおり分類を修正します。「設定 → AI分類の改善 → 変更履歴をCSV出力」で、未分類からの変更やAI取込みの修正履歴を確認できます。',
          '全案件に使える修正例を選び、出力用の摘要から個人名などを除いて改善用プロンプトをコピーします。',
          'AIの回答を貼り付け、追加と削除を確認して「次回用に保存」を押します。',
        ],
        note: '同じ摘要でも分類が異なる場合は、共通ルールにできるか確認してください。保存したルールは次回の分類依頼から使われます。',
        link: { label: 'AI分類の改善を開く', to: '/settings?section=ai', inCase: false },
      },
      {
        id: 'direct', title: '取引を直接入力する',
        steps: [
          '登録先の口座を選び（口座が1つだけなら選択済みです）、日付、摘要、出金または入金を入力します。日付を入れると横に和暦が出るので、通帳の日付と見比べられます。残高も入力すると計算上の残高と比較できます。',
          'Enterで次の欄、Shift＋Enterで前の欄に移動します。同じ日付の取引は、行の「︙」から「下に1行追加」を選びます。',
          '「重複を確認」で登録済みの取引を確認し、件数と出金・入金の合計を確かめて登録します。空行と日付だけの行は登録されません。',
        ],
        link: { label: '直接入力を開く', to: '/direct', inCase: true },
      },
    ],
  },
  {
    title: '取引の整理・分析',
    icon: ListChecks,
    topics: [
      {
        id: 'search', title: '日付・金額・摘要で取引を探す',
        steps: [
          '「取引一覧・検索」に摘要の一部を入力します。「詳細条件」で期間、金額、口座、分類も指定できます。',
          '同じ日の取引や同額の取引を探すときは、行末の「…」で「この日の取引だけ表示」または「この金額の取引だけ表示」を選びます。',
          '複数の取引に印を付けると、分類の変更・付箋・削除をまとめて行えます。「全◯件を選択」で、次のページ以降も含めて条件に合う取引をすべて選べます。',
          '絞り込みをやめるときは「すべて解除」を押します。',
        ],
        link: { label: '取引一覧・検索を開く', to: '?tab=all', inCase: true },
      },
      {
        id: 'review', title: '未分類の取引を整理する・分類を元に戻す',
        steps: [
          '「未分類」で「1件ずつ」または「摘要ごと」を選び、対象と件数を確認して分類します。',
          '複数の取引をまとめて変更する場合は「1件ずつ」で対象にチェックを入れ、変更後の分類を選びます。',
          '分類を間違えた場合は、画面上部の「元に戻す」で直前の分類変更を取り消せます。',
        ],
        link: { label: '未分類を開く', to: '?tab=unclassified', inCase: true },
      },
      {
        id: 'suggestions', title: '分類候補を適用する・キーワードを登録する',
        steps: [
          '「分類候補」で摘要と候補を見比べ、表示された取引だけを分類する場合は「○件を分類」を押します。',
          '「分類＋登録」はキーワードを登録し、一致するほかの未分類取引も分類します。「見送る」は候補を一時的に隠します。',
        ],
        note: '一括適用は表示条件に関係なく、付箋のない未分類取引から信頼度で選びます。見送った候補も対象になるため、適用件数を確認してください。',
        link: { label: '分類候補を開く', to: '?tab=ai', inCase: true },
      },
      {
        id: 'cleanup', title: '重複の確認・一括置換・範囲削除をする',
        steps: [
          '「データクレンジング」の「重複の確認」で通帳と照合し、「残す」と「削除対象」を確認します。同じ日・金額の別取引に注意してください。',
          '表記をまとめて直す場合は「一括置換」で変更前後の値と対象件数を確認します。',
          'まとめて消す場合は「範囲削除・復元」で口座と期間を選び、対象の件数と取引を確認します。取引IDの範囲でも指定できます。',
        ],
        note: '範囲削除・重複の削除・取引一覧などでまとめて消した取引は、直前の1回分を「範囲削除・復元」から戻せます。1件ずつの削除・口座の削除・一括置換は元に戻せません。',
        link: { label: 'データクレンジングを開く', to: '?tab=cleanup', inCase: true },
      },
      {
        id: 'analysis', title: '月ごとの入出金や口座間の資金移動を確認する',
        steps: [
          '「概要」の月別グラフで気になる棒を押すと、その期間の取引一覧に移動します。',
          '「資金移動フロー」では出金元と入金先の日付、金額、差額を確認します。摘要や分類で絞り込み、元の通帳と照合してください。「未処理だけ表示」で、まだ通帳間移動に分類していない組だけに絞れます。',
          '照合する日数と金額差は「設定」の「分析条件」で変更できます。全案件に適用されます。',
        ],
        link: { label: '資金移動フローを開く', to: '?tab=transfers', inCase: true },
      },
    ],
  },
  {
    title: '質問・資料出力・設定',
    icon: Printer,
    topics: [
      {
        id: 'questions', title: '付箋を付けてお客様への質問をまとめる',
        steps: [
          '「取引一覧・検索」で質問したい取引に付箋を付けます。取引はそのまま一覧に残ります。',
          '「質問候補」で「未記入へ」を押し、質問文を入力します。「下書きを使う」で定型文を編集できます。「未記入」「記入済み」で表示を絞れます。',
          '「お客様への確認事項」で書面を開き、印刷またはExcel出力します。質問文が未記入の取引は書面に載りません。',
        ],
        link: { label: '質問候補を開く', to: '?tab=flagged', inCase: true },
      },
      {
        id: 'passbooks', title: '通帳の有無と残高証明書を照合する',
        steps: [
          '案件のメニューの「出力・バックアップ」から「通帳有無一覧表」を開き、銀行名や口座番号で検索します。',
          '「通帳のみ」で年を押すと、○（あり）と −（なし）が切り替わります。続く年は「範囲でまとめて設定」が便利です。「残高のみ」で通帳残高と残高証明書の金額を比較でき、「残高不一致」を押すと合わない口座だけになります。',
          '金額や備考は入力欄を離れると保存されます。印刷とExcel出力は絞り込み中も全口座が対象です。',
        ],
        link: { label: '通帳有無一覧表を開く', to: '/passbooks', inCase: true },
      },
      {
        id: 'export', title: 'Excel出力・バックアップ・復元をする',
        steps: [
          '案件のメニューの「出力・バックアップ」で「分類別Excel出力」を押すと、分類ごとのシートを含む資料を作成できます。',
          '案件単位で保管するには同じメニューで「JSONバックアップ」を選びます。',
          '全案件を保管する場合は案件一覧の下にある「全案件をJSON書き出し」、保存したデータを読み込む場合は「JSONから復元」を選びます。',
        ],
        link: { label: '案件一覧を開く', to: '/' },
      },
      {
        id: 'settings', title: '分析条件・分類パターン・質問文を変更する',
        steps: [
          '「設定」で変更する項目を選びます。「分類パターン」では分類名やキーワードで検索できます。',
          '変更は項目ごとに保存します。「未保存」の表示が残っていないか確認してから画面を離れます。',
        ],
        note: '設定画面の変更は全案件に適用されます。案件だけのキーワードは、その案件の「分類候補」で登録できます。',
        link: { label: '設定を開く', to: '/settings' },
      },
    ],
  },
];

const normalize = (text: string) => text.normalize('NFKC').toLowerCase();

export function HelpPage() {
  useDocumentTitle('使い方');
  const { state, hash } = useLocation();
  const from = typeof state?.fromCase === 'string' ? state.fromCase : '';
  const casePath = from.match(/^\/cases\/\d+(?=\?|$)/)?.[0];
  const [query, setQuery] = useState('');
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const results = groups.map((group) => ({
    ...group,
    topics: group.topics.filter((topic) => {
      const text = normalize([group.title, topic.title, ...topic.steps, topic.note].join(' '));
      return terms.every((term) => text.includes(term));
    }),
  }));
  const count = results.reduce((n, group) => n + group.topics.length, 0);

  useEffect(() => {
    const target = document.getElementById(hash.slice(1));
    if (target instanceof HTMLDetailsElement) {
      target.open = true;
      target.scrollIntoView({ block: 'start' });
    } else window.scrollTo(0, 0);
  }, [hash]);

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-5 text-slate-800">
      <Breadcrumb items={[{ label: '案件一覧', to: '/' }, { label: '使い方' }]} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">使い方</h1>
        {casePath ? (
          <Link to={from} className="btn btn-secondary btn-sm"><ArrowLeft size={16} />案件に戻る</Link>
        ) : (
          <Link to="/?new=1" className="btn btn-primary btn-sm">新規案件を作る<ArrowRight size={16} /></Link>
        )}
      </div>
      <div role="search" className="space-y-2">
        <div className="flex items-center gap-2">
          <label className="relative min-w-0 flex-1">
            <Search size={18} className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input type="search" className="input py-2.5 pl-10" aria-label="使い方を検索" placeholder="CSV、重複、付箋などで検索"
              value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          {query && <button type="button" className="btn btn-secondary" onClick={() => setQuery('')}>クリア</button>}
        </div>
        <p role="status" className="text-sm text-slate-600">
          {terms.length ? (count ? `${count}件の手順が見つかりました` : '該当する手順がありません。短い言葉で検索してください。')
            : '初めての方は、案件を作成し、通帳データを取り込んでから未分類の取引を整理します。'}
        </p>
      </div>
      {results.map(({ title, icon: Icon, topics }) => topics.length > 0 && (
        <section key={title}>
          <h2 className="mb-2 flex items-center gap-2 font-semibold"><Icon size={18} className="text-blue-700" aria-hidden="true" />{title}</h2>
          <div className="card divide-y divide-slate-200">
            {topics.map((topic) => {
              const link = topic.link;
              return (
                <details key={topic.id + Boolean(terms.length)} id={topic.id} open={terms.length > 0 || hash === '#' + topic.id}
                  className="group scroll-mt-28 rounded-lg open:bg-blue-50/40">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm font-medium hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600">
                    {topic.title}<ChevronDown size={16} className="shrink-0 text-slate-500 group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="space-y-3 px-4 pb-4 text-sm leading-6">
                    <ol className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-blue-800">
                      {topic.steps.map((step) => <li key={step}>{step}</li>)}
                    </ol>
                    {topic.note && <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-950">{topic.note}</p>}
                    {link && (!link.inCase || casePath) && (
                      <Link to={link.inCase ? casePath + link.to : link.to} className="inline-flex items-center gap-1 font-medium text-blue-800 underline underline-offset-2">
                        {link.label}<ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        </section>
      ))}
      <Link to="/" className="inline-flex items-center gap-1 py-2 text-sm text-blue-800 hover:underline"><ArrowLeft size={15} />案件一覧へ戻る</Link>
    </div>
  );
}
