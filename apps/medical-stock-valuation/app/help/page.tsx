import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BTN } from '@/lib/button-styles';

export const metadata: Metadata = {
  title: '使い方 | 出資持分の評価額試算ツール',
  description: '医療法人の出資持分の試算に必要な資料と、入力・結果確認・保存の手順',
};

const sections = [
  { id: 'prepare', title: '準備する' },
  { id: 'input', title: '評価データを入力する' },
  { id: 'results', title: '計算結果を確認・出力する' },
  { id: 'saved-data', title: '評価データを保存・再開する' },
];

const steps = [
  {
    title: 'STEP 0　基本情報',
    description: '医療法人名、年度、担当者を選びます。一覧にない場合は「会社マスタ設定」「担当者マスタ設定」で登録します。年度に「データ未登録」と表示された場合は、「類似業種データ設定」で確認できます。',
  },
  {
    title: 'STEP 1　医療法人の規模',
    description: '正職員数、総資産、売上高について、該当する範囲を選びます。',
  },
  {
    title: 'STEP 2　財務データ',
    description: '決算書を見ながら、純資産と利益を該当する期の欄に円単位で入力します。課税時期の純資産は、帳簿価額と相続税評価額の入力欄を確認してください。',
  },
  {
    title: 'STEP 3　出資者情報',
    description: '出資者名簿から、出資者ごとに氏名と出資金額を円単位で入力します。入力後、出資金額の合計を名簿と照合します。',
  },
];

export default function HelpPage() {
  return (
    <main className="mx-auto max-w-4xl text-gray-700">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0">使い方</h1>
        <Link href="/" className={BTN}>
          <ArrowLeft size={20} aria-hidden="true" />
          入力画面に戻る
        </Link>
      </div>

      <nav aria-label="使い方の目次" className="card">
        <ul className="flex flex-wrap gap-x-5 gap-y-2">
          {sections.map(({ id, title }) => (
            <li key={id}>
              <a href={`#${id}`} className="font-medium text-emerald-800 underline underline-offset-4">
                {title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <section id={sections[0].id} className="card">
        <h2 className="mt-0">{sections[0].title}</h2>
        <p>直近3期分の決算書と出資者名簿を用意します。</p>
        <p className="mt-2">
          操作を試すときは、入力画面の「サンプルデータを読み込む」を使います。入力中の内容がサンプルに置き換わるため、必要なデータは先に保存してください。
        </p>
      </section>

      <section id={sections[1].id} className="card">
        <h2 className="mt-0">{sections[1].title}</h2>
        <ol className="space-y-4">
          {steps.map(({ title, description }) => (
            <li key={title} className="border-l-2 border-emerald-200 pl-4">
              <h3 className="font-semibold text-gray-900">{title}</h3>
              <p className="mt-1">{description}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id={sections[2].id} className="card">
        <h2 className="mt-0">{sections[2].title}</h2>
        <p>
          入力画面の下にある「計算結果を確認する」を押します。評価額の概算、みなし贈与税額、出資者ごとの内訳を確認できます。電卓アイコンを押すと、該当する項目の計算過程が開きます。
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5">
          <li>計算結果を表形式で出力するには「Excelダウンロード」を使います。</li>
          <li>入力データをファイルで持ち出すには「JSONエクスポート」を使います。</li>
          <li>印刷や PDF 保存は「印刷」から行います。</li>
        </ul>
      </section>

      <section id={sections[3].id} className="card">
        <h2 className="mt-0">{sections[3].title}</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>別の評価データとして残すには「新規保存」を使います。既存の評価データを読み込んで更新するときは「上書保存」を使います。</li>
          <li>保存した評価データを再開するには、STEP 0 の「読み込み」で一覧を開き、対象行の「読込」を押します。</li>
          <li>出力済みの評価データを読み込むには、保存データ一覧の「JSONインポート」を使います。</li>
          <li>マスタを含む全データは、保存データ一覧の「バックアップ」で書き出し、「復元」で読み込みます。</li>
        </ul>
      </section>
    </main>
  );
}
