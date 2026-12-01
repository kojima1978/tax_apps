import { useRef, useState } from 'react';
import { INDUSTRY_EXTRACTION_PROMPT } from './industryExtractionPrompt';
import { MonthRangeFields } from './MonthRangeFields';
import { ALL_MONTHS, extractionPeriodInstruction, monthRangeError, type MonthRange } from './monthRange';

export function ExtractionPromptPanel({ onOpenTransfer }: { onOpenTransfer: () => void }) {
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [message, setMessage] = useState('');
  const [copying, setCopying] = useState(false);
  const [period, setPeriod] = useState<MonthRange>(ALL_MONTHS);
  const periodError = monthRangeError(period);
  const prompt = periodError ? '' : `${INDUSTRY_EXTRACTION_PROMPT}\n\n${extractionPeriodInstruction(period)}`;

  const copy = async () => {
    if (periodError) return;
    setCopying(true);
    setMessage('');
    try {
      await navigator.clipboard.writeText(prompt);
      setMessage('プロンプトをコピーしました。AIにPDFを添付して貼り付けてください。');
    } catch {
      promptRef.current?.focus();
      promptRef.current?.select();
      setMessage('自動コピーができませんでした。選択されたプロンプトをCtrl+C（Macは⌘C）でコピーしてください。');
    } finally {
      setCopying(false);
    }
  };

  return (
    <section className="admin-detail">
      <h3 className="admin-detail-title">PDFからJSONを取り出すプロンプト</h3>
      <p className="admin-note">Codex・Claude・Geminiで共通に使えます。年分と対象月は添付した資料から読み取ります。</p>
      <p className="admin-note">
        対応形式：月ごとに①～⑤が並ぶ「業種目別株価等一覧表」と、基礎情報・月別株価が別ページで
        株価と2年平均が上下2段に並ぶ「類似業種比準価額計算上の業種目及び業種目別株価等」の別紙。
        同じプロンプトで形式を判別し、別紙では前年11・12月の株価も抽出します。
      </p>
      <p className="admin-note">推測は禁止です。全件の原資料照合・独立した再抽出・最終JSON照合の3回チェックと検証報告を必須にしています。未確認が残る場合は完成扱いにしません。</p>
      <MonthRangeFields label="抽出する月の範囲" value={period} onChange={value => { setPeriod(value); setMessage(''); }} />
      <ol className="admin-prompt-steps">
        <li>下のプロンプトをコピーします。</li>
        <li>利用するAIに「業種目別株価等一覧表」などのPDFを添付し、プロンプトを貼り付けて実行します。</li>
        <li>生成されたJSONを.jsonファイルとして保存し、資料と業種目件数・年月・数値を確認します。</li>
        <li>「JSONで入出力」の「読み込み」でファイルを選び、プレビューを確認して登録します。</li>
      </ol>
      <p className="admin-note">
        読み込みでは「未登録の月だけ追加」が標準です。訂正時は「指定月を上書き」、B・C・Dなどの訂正は
        「基礎情報を更新」を選び、差分を確認して登録します。未登録の年分では基礎情報もまとめて登録します。
      </p>
      <div className="admin-prompt-actions">
        <button type="button" className="app-tool-btn admin-btn-primary" onClick={() => void copy()} disabled={copying || !!periodError}>
          {copying ? 'コピー中…' : '抽出プロンプトをコピー'}
        </button>
        <button type="button" className="app-tool-btn" onClick={onOpenTransfer}>JSONの読み込みへ</button>
      </div>
      <p className="admin-note" role="status">{message}</p>
      <label className="admin-label" htmlFor="industry-extraction-prompt">抽出プロンプト（選択してコピーもできます）</label>
      <textarea
        ref={promptRef}
        id="industry-extraction-prompt"
        className="admin-input admin-prompt-text"
        value={prompt}
        readOnly
        rows={20}
        spellCheck={false}
      />
    </section>
  );
}
