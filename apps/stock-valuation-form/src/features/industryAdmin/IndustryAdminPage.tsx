import { useState } from 'react';
import { useIndustryDataset, useReloadIndustryDataset } from '@/data/IndustryDataProvider';
import { AdminAlert } from './AdminAlert';
import { NewYearPanel } from './NewYearPanel';
import { YearListPanel } from './YearListPanel';
import { YearTransferPanel } from './YearTransferPanel';
import { ExtractionPromptPanel } from './ExtractionPromptPanel';

type PanelId = 'list' | 'newYear' | 'prompt' | 'transfer' | 'references';

const COMPARISON_PDF_URL = `${import.meta.env.BASE_URL}industry-classification-comparison-2025.pdf`;

const PANELS: ReadonlyArray<{ id: PanelId; label: string; description: string }> = [
  {
    id: 'list',
    label: '登録済みの年分',
    description: '登録状況のアイコンをクリックすると中身を開きます。'
      + '月をクリックすればその月の株価を直接入力・貼り付けで登録でき、基礎情報からはB・C・Dを訂正できます。',
  },
  { id: 'newYear', label: '年分を新規追加', description: '新しい年分の業種目マスタとB・C・Dを貼り付けて登録します。' },
  {
    id: 'prompt',
    label: 'AIでJSON抽出',
    description: '年度途中の資料から登録用JSONを作るための、AIに渡すプロンプトをコピーできます。',
  },
  {
    id: 'transfer',
    label: 'JSONで入出力',
    description: 'JSONの取込・書き出しを行います。登録前に、対象の年分と変更内容を確認できます。',
  },
  {
    id: 'references',
    label: '参考資料',
    description: '業種目の対比表と、日本標準産業分類の検索ページを開けます。',
  },
];

/**
 * 業種目データ管理画面。帳票とは別画面（`#industry-data`）で開く。
 * 年分だけを削除する操作は用意しない。JSONによる完全復元は差分確認と更新前バックアップを伴う。
 */
export function IndustryAdminPage({ onClose, backLabel = '← 帳票に戻る' }: { onClose: () => void; backLabel?: string }) {
  const dataset = useIndustryDataset();
  const reload = useReloadIndustryDataset();
  const [panel, setPanel] = useState<PanelId>('list');
  /*
   * 年分を作った直後の受け渡し。作成画面はタブを移ると消えるので、
   * 「どの年分を開くか」と「作成できた旨」はここで持つ。
   */
  const [focusYear, setFocusYear] = useState<number | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);

  const years = dataset.years;
  const active = PANELS.find((candidate) => candidate.id === panel)!;

  const selectPanel = (id: PanelId) => {
    setPanel(id);
    // 自分でタブを選び直したなら、直前の作成の報せはもう用済み。
    setNotice(null);
  };

  const openCreatedYear = (gregorianYear: number, message: string) => {
    setFocusYear(gregorianYear);
    setNotice(message);
    setPanel('list');
  };

  return (
    <div className="app-root admin-root" style={{ fontFamily: '"Noto Sans JP", sans-serif' }}>
      <header className="app-header">
        <button type="button" className="app-home-link admin-back" onClick={onClose}>
          {backLabel}
        </button>
        <div className="app-header-title">業種目データ管理</div>
      </header>

      <div className="app-topbar admin-topbar">
        <nav className="admin-tabs" aria-label="管理メニュー">
          {PANELS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`admin-tab${item.id === panel ? ' admin-tab-active' : ''}`}
              aria-current={item.id === panel ? 'true' : undefined}
              onClick={() => selectPanel(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="admin-shell">
        <p className="admin-description">{active.description}</p>

        {notice && <AdminAlert kind="ok" scrollKey={notice}>{notice}</AdminAlert>}

        {panel === 'list' && (
          <YearListPanel years={years} onUpdated={reload} focusYear={focusYear} />
        )}
        {panel === 'newYear' && (
          <NewYearPanel years={years} onCreated={reload} onOpenYear={openCreatedYear} />
        )}
        {panel === 'transfer' && <YearTransferPanel years={years} onImported={reload} />}
        {panel === 'prompt' && <ExtractionPromptPanel onOpenTransfer={() => selectPanel('transfer')} />}
        {panel === 'references' && (
          <div className="admin-panel-body">
            <section className="admin-detail" aria-labelledby="industry-comparison-pdf-title">
              <h2 className="admin-detail-title" id="industry-comparison-pdf-title">類似業種の対比表（国税庁・令和7年分）</h2>
              <div className="admin-reference-actions">
                <a className="app-tool-btn app-tool-btn-primary" href={COMPARISON_PDF_URL} target="_blank" rel="noopener">PDFを開く・印刷（別タブ）</a>
                <a className="app-tool-btn" href={COMPARISON_PDF_URL} download="類似業種の対比表_令和7年分.pdf">PDFをダウンロード</a>
              </div>
              <p className="admin-description">印刷するには、PDFを開いてビューアーの印刷ボタンを押してください。</p>
            </section>
            <section className="admin-detail" aria-labelledby="industry-estat-title">
              <h2 className="admin-detail-title" id="industry-estat-title">日本標準産業分類</h2>
              <div className="admin-reference-actions">
                <a href="https://www.e-stat.go.jp/classifications/terms/10" target="_blank" rel="noopener noreferrer">e-Statで分類を検索（別タブ）</a>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
