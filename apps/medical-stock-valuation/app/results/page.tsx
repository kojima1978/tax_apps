'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BookOpen, Save, FileText, Calculator, FileJson, Printer } from 'lucide-react';
import { FormData, CalculationResult } from '@/lib/types';
import { calculateEvaluation } from '@/lib/calculations';
import { BenchmarkError, isEvaluationYear, loadValuationBenchmark, type BenchmarkForm } from '@/lib/similar-industry';
import { useSaveValuation } from '@/hooks/useSaveValuation';
import { validateBasicInfo, formatSen, formatYen } from '@/lib/utils';
import { toWareki } from '@/lib/date-utils';
import { BTN, INLINE_BTN } from '@/lib/button-styles';
import CalculationDetailsModal from '@/components/CalculationDetailsModal';
import SimilarIndustryDetails from '@/components/calculation-details/SimilarIndustryDetails';
import NetAssetDetails from '@/components/calculation-details/NetAssetDetails';
import PerShareDetails from '@/components/calculation-details/PerShareDetails';
import PrintHeader from '@/components/PrintHeader';
import { useToast } from '@/components/Toast';
import { exportValuationJson } from '@/lib/json-export-import';
import ResultsExcelExport from '@/components/ResultsExcelExport';

function CalculationProcessButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={INLINE_BTN} title="計算過程を表示">
      <Calculator size={14} />
    </button>
  );
}

const AMOUNT_BADGE = 'inline-block bg-blue-100 rounded-full px-6 py-3 text-lg font-bold';

function AmountBadge({ value }: { value: string }) {
  return <div className={AMOUNT_BADGE}>{value}</div>;
}

export default function Results() {
  const router = useRouter();
  const toast = useToast();
  const [result, setResult] = useState<CalculationResult | null>(null);
  const [formData, setFormData] = useState<BenchmarkForm | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settingsYear, setSettingsYear] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { saveOverwrite } = useSaveValuation();
  const [modalOpen, setModalOpen] = useState<'similar' | 'netAsset' | 'perShare' | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDataAndCalculate() {
      let inputYear: string | null = null;
      try {
        const savedData = localStorage.getItem('formData');
        if (!savedData) {
          setLoadError('試算する入力データがありません。入力画面から試算を実行してください。');
          return;
        }
        const input: FormData = JSON.parse(savedData);
        inputYear = isEvaluationYear(input?.fiscalYear) ? input.fiscalYear : null;
        const data = await loadValuationBenchmark(input, controller.signal);
        const calculation = calculateEvaluation(data);
        if (!controller.signal.aborted) {
          setFormData(data);
          setResult(calculation);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof BenchmarkError ? error.message : '評価額を計算できませんでした。入力内容をご確認ください。');
        if (error instanceof BenchmarkError && (error.kind === 'missing' || error.kind === 'invalid')) {
          setSettingsYear(inputYear);
        }
      }
    }

    void loadDataAndCalculate();
    return () => controller.abort();
  }, [attempt]);

  const saveToDatabase = async () => {
    if (!formData) {
      toast.warning('保存するデータがありません');
      return;
    }

    const validation = validateBasicInfo({
      fiscalYear: formData.fiscalYear,
      companyName: formData.companyName,
      personInCharge: formData.personInCharge
    });

    if (!validation.isValid) {
      toast.warning('STEP0の基本情報が不足しています。入力画面に戻って入力してください');
      return;
    }

    const saveResult = await saveOverwrite(formData);
    if (saveResult.success) {
      toast.success('データをデータベースに保存しました');
      setFormData({ ...formData, id: saveResult.id });
    } else {
      toast.error('データの保存に失敗しました。再度お試しください');
    }
  };

  if (loadError) {
    return <section className="card">
      <h1>試算を実行できません</h1>
      <p role="alert">{loadError} 評価結果・印刷・Excel出力は行いません。</p>
      <div className="no-print flex flex-wrap gap-3">
        <Link href="/" className={BTN}>入力画面に戻る</Link>
        {settingsYear ? <Link href={`/similar-industry-settings?year=${encodeURIComponent(settingsYear)}`} className={BTN}>類似業種データ設定</Link> : null}
        <button type="button" className={BTN} onClick={() => {
          setLoadError(null);
          setSettingsYear(null);
          setAttempt(value => value + 1);
        }}>再試行</button>
      </div>
    </section>;
  }

  if (!result || !formData) {
    return (
      <div>
        <p>データを読み込んでいます...</p>
      </div>
    );
  }

  const sizeMultiplier = result.companySize === '大会社' ? 0.7 : result.companySize.includes('中会社') ? 0.6 : 0.5;
  const reiwa = formData.fiscalYear ? `${toWareki(formData.fiscalYear)}年度` : '';

  const handleJsonExport = () => {
    if (formData && result) {
      exportValuationJson(formData);
      toast.success('JSONファイルをエクスポートしました');
    }
  };

  return (
    <div>
      <PrintHeader title="出資持分の評価額試算（計算結果）" personInCharge={formData.personInCharge || ''} companyName={formData.companyName || ''} reiwa={reiwa} />
      <div className="no-print mb-6 flex-wrap items-center justify-between gap-3">
        <h1 className="m-0">評価額の概算（計算結果）</h1>
        <Link href="/help" className={BTN}>
          <BookOpen size={20} aria-hidden="true" />
          使い方
        </Link>
      </div>

      <div className="card">
        <h2 className="mt-0">1．出資持分評価額・持分なし医療法人移行時のみなし贈与税額</h2>

        <div className="flex justify-between items-center gap-4">
          <div className="flex-1 text-center">
            <div className="text-lg font-bold mb-3">設立時<br />&nbsp;</div>
            <div className="mb-3">
              <img src="/medical/doctor.svg" alt="医療法人" className="mx-auto" width="120" height="80" />
            </div>
            <div className="font-bold mb-2">当初出資額</div>
            <AmountBadge value={formatSen(result.totalCapital)} />
          </div>

          <div className="text-blue-500 text-4xl">→</div>

          <div className="flex-1 text-center">
            <div className="text-lg font-bold mb-3">現在<br />（持分あり医療法人）</div>
            <div className="mb-3">
              <img src="/medical/hospital.svg" alt="医療法人" className="mx-auto" width="120" height="80" />
            </div>
            <div className="font-bold mb-2">出資持分評価額</div>
            <AmountBadge value={formatSen(result.totalEvaluationValue)} />
          </div>

          <div className="text-blue-400 text-4xl">→</div>

          <div className="flex-1 text-center">
            <div className="text-lg font-bold mb-3">移行後<br />（持分なし医療法人）</div>
            <div className="mb-3">
              <img src="/medical/hospital2.svg" alt="医療法人" className="mx-auto" width="120" height="80" />
            </div>
            <div className="font-bold mb-2">みなし贈与税額</div>
            <AmountBadge value={formatSen(result.deemedGiftTax)} />
          </div>
        </div>

        <p className="text-sm text-gray-600 mt-4 text-center">
          ※全出資者がすべての持分を放棄した場合の、医療法人へのみなし贈与税額の試算です。
        </p>
      </div>

      <div className="card">
        <h2 className="mt-0">2．各出資者の出資持分評価額</h2>
        <table>
          <thead>
            <tr>
              <th className="text-center">№</th>
              <th className="text-left">出資者名</th>
              <th className="text-right">出資金額</th>
              <th className="text-right">出資持分評価額</th>
              <th className="text-right">贈与税額</th>
            </tr>
          </thead>
          <tbody>
            {result.investorResults.map((investor, index) => (
              <tr key={index}>
                <td className="text-center">{index + 1}</td>
                <td className="text-left">{investor.name || ''}</td>
                <td className="text-right">{formatSen(Math.round((investor.amount || 0) / 1000))}</td>
                <td className="text-right">{formatSen(investor.evaluationValue || 0)}</td>
                <td className="text-right">{formatSen(investor.giftTax || 0)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-gray-100 font-bold">
              <td className="text-center">合計</td>
              <td></td>
              <td className="text-right">
                {formatSen(Math.round(formData.investors.reduce((sum, inv) => sum + (inv.amount || 0), 0) / 1000))}
              </td>
              <td className="text-right">
                {formatSen(result.investorResults.reduce((sum, inv) => sum + (inv.evaluationValue || 0), 0))}
              </td>
              <td className="text-right">
                {formatSen(result.investorResults.reduce((sum, inv) => sum + (inv.giftTax || 0), 0))}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="print-page-break" />

      <PrintHeader title="出資持分の評価額試算（詳細情報）" personInCharge={formData.personInCharge || ''} companyName={formData.companyName || ''} reiwa={reiwa} />

      <div className="card">
        <h2 className="mt-0">（参考）出資持分評価額を算定する上での各要素</h2>
        <table>
          <thead>
            <tr>
              <th className="text-left">項目</th>
              <th className="text-right">対象法人</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>医療法人規模</td>
              <td className="text-right">{result.companySize}</td>
            </tr>
            <tr>
              <td>特定の評価会社の該当判定</td>
              <td className="text-right">{result.specialCompanyType}</td>
            </tr>
            <tr>
              <td>出資金額総額</td>
              <td className="text-right">{formatSen(result.totalCapital)}</td>
            </tr>
            <tr>
              <td>総出資口数（1口50円と仮定）</td>
              <td className="text-right">{result.totalShares.toLocaleString('ja-JP')}口</td>
            </tr>
            <tr>
              <td>出資持分の相続税評価額</td>
              <td className="text-right">{formatSen(result.inheritanceTaxValue)}</td>
            </tr>
            <tr>
              <td>持分なし医療法人移行時のみなし贈与税額</td>
              <td className="text-right">{formatSen(result.deemedGiftTax)}</td>
            </tr>
            <tr>
              <td className="flex items-center justify-between">
                <span>1口あたりの類似業種比準価額方式による評価額</span>
                <CalculationProcessButton onClick={() => setModalOpen('similar')} />
              </td>
              <td className="text-right">{formatYen(result.perShareSimilarIndustryValue)}</td>
            </tr>
            <tr>
              <td className="pl-6">類似業種の{toWareki(formData.similarIndustryData.fiscal_year)}年度平均株価</td>
              <td className="text-right">
                {formData.similarIndustryData.average_stock_price}円
              </td>
            </tr>
            <tr>
              <td className="pl-6">類似業種の利益</td>
              <td className="text-right">
                {formData.similarIndustryData.profit_per_share}円
              </td>
            </tr>
            <tr>
              <td className="pl-6">類似業種の純資産</td>
              <td className="text-right">
                {formData.similarIndustryData.net_asset_per_share}円
              </td>
            </tr>
            <tr>
              <td className="flex items-center justify-between">
                <span>1口あたりの純資産価額方式による評価額</span>
                <CalculationProcessButton onClick={() => setModalOpen('netAsset')} />
              </td>
              <td className="text-right">{formatYen(result.perShareNetAssetValue)}</td>
            </tr>
            <tr>
              <td>L値（併用割合）</td>
              <td className="text-right">{result.lRatio.toFixed(2)}</td>
            </tr>
            <tr>
              <td>評価方式</td>
              <td className="text-right">{result.evaluationMethod}</td>
            </tr>
            <tr>
              <td className="flex items-center justify-between">
                <span>1口あたりの評価額</span>
                <CalculationProcessButton onClick={() => setModalOpen('perShare')} />
              </td>
              <td className="text-right">{formatYen(result.perShareValue)}</td>
            </tr>
          </tbody>
        </table>

        <p className="text-sm text-gray-600 mt-4">
          ※ 類似業種の株価等は、{toWareki(formData.similarIndustryData.fiscal_year)}年度の登録データを使用しています。
        </p>
      </div>

      <div className="print-page-break" />

      <PrintHeader title="出資持分の評価額試算（計算過程）" personInCharge={formData.personInCharge || ''} companyName={formData.companyName || ''} reiwa={reiwa} />

      <div className="print-only flex-col">
        <div className="card">
          <SimilarIndustryDetails formData={formData} totalShares={result.totalShares} sizeMultiplier={sizeMultiplier} />
        </div>
        <div className="card">
          <NetAssetDetails formData={formData} totalShares={result.totalShares} />
        </div>
        <div className="card">
          <PerShareDetails result={result} />
        </div>
      </div>

      <div className="no-print flex-col gap-3 items-center">
        <div className="flex justify-center gap-4">
          <button onClick={() => router.back()} className={BTN}>
            <ArrowLeft size={20} />
            入力画面に戻る
          </button>
          <button onClick={() => window.print()} className={BTN}>
            <Printer size={20} />
            印刷
          </button>
          <button onClick={() => router.push('/gift-tax-table')} className={BTN}>
            <FileText size={20} />
            相続税額早見表を見る →
          </button>
        </div>
        <div className="flex justify-center gap-4">
          <button onClick={handleJsonExport} className={BTN}>
            <FileJson size={20} />
            JSONエクスポート
          </button>
          <button onClick={saveToDatabase} className={BTN}>
            <Save size={20} />
            保存
          </button>
          <ResultsExcelExport formData={formData} result={result} />
        </div>
      </div>

      {modalOpen && formData && (
        <CalculationDetailsModal
          isOpen={true}
          onClose={() => setModalOpen(null)}
          type={modalOpen}
          formData={formData}
          totalShares={result.totalShares}
          sizeMultiplier={sizeMultiplier}
          result={result}
        />
      )}
    </div>
  );
}
