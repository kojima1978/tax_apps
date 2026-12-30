import {
  BookOpenCheck,
  Building2,
  CircleAlert,
  CreditCard,
  FileCheck2,
  Landmark,
  MapPin,
  ShieldCheck,
  UserRoundCheck,
  WalletCards,
  type LucideIcon,
} from 'lucide-react';
import {
  ACQUISITION_GUIDES,
  formatAcquisitionGuideRequest,
  type AcquisitionGuideDefinition,
  type AcquisitionGuideId,
  type AcquisitionGuideVisual,
} from '@/constants/acquisitionGuides';
import { getContactLine, getFullAddress, useCompanyInfo } from '@/shared/staff-directory/company';
import { RetryImage } from '@/components/ui/RetryImage';

type SelectedAcquisitionGuidePrintProps = {
  selectedIds: AcquisitionGuideId[];
  currentDate: string;
  clientName: string;
  deceasedName: string;
  personInCharge: string;
  imageUrls: Partial<Record<AcquisitionGuideId, string>>;
};
const VISUAL_ICONS: Record<AcquisitionGuideVisual, LucideIcon> = {
  registry: BookOpenCheck,
  certificate: Building2,
  bank: WalletCards,
  insurance: ShieldCheck,
  'family-tree': Landmark,
};

/** 情報が多く、余白を詰めて注意書きを右列へ回さないと A4 横1枚に収まらない案内 */
const DENSE_GUIDE_IDS = new Set<AcquisitionGuideId>(['bank-balance', 'bank-transaction-history', 'bank-account-closure']);

const GuideSample = ({ guide, imageUrl }: { guide: AcquisitionGuideDefinition; imageUrl?: string }) => {
  const Icon = VISUAL_ICONS[guide.visual];
  const placeholder = (
    <div className="guide-selection-sample-placeholder" role="img" aria-label={`${guide.sampleTitle}の簡易図解`}>
      <Icon className="guide-selection-sample-icon text-slate-900" aria-hidden="true" />
      <p className="guide-selection-sample-label font-bold tracking-widest text-slate-900">書類の見分け方</p>
      <p className="guide-selection-sample-title font-bold text-slate-900">{guide.sampleTitle}</p>
      <div className="guide-selection-sample-diagram w-full" aria-hidden="true">
        <div className="w-3/4 rounded bg-slate-300" />
        <div className="w-full rounded bg-slate-200" />
        <div className="w-5/6 rounded bg-slate-200" />
        <div className="guide-selection-sample-cells grid grid-cols-3 gap-2">
          <div className="rounded border border-slate-300" />
          <div className="rounded border border-slate-300" />
          <div className="rounded border border-slate-300" />
        </div>
      </div>
      <p className="guide-selection-sample-note text-slate-500">実際の様式は発行元によって異なります。</p>
    </div>
  );
  if (!imageUrl) return placeholder;
  return <RetryImage src={imageUrl} alt={`${guide.sampleTitle}の見本`} className="guide-selection-sample-image" fallback={placeholder} />;
};

const GuideCautions = ({ cautions }: { cautions: string[] }) => (
  <div className="guide-selection-caution-box mt-3 flex gap-2 rounded-lg border border-red-400 bg-white p-3 text-xs leading-relaxed text-slate-950">
    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
    <ul className="space-y-1">{cautions.map((item) => <li key={item}>・{item}</li>)}</ul>
  </div>
);

const renderGuideRequest = (guide: AcquisitionGuideDefinition, deceasedName: string) => {
  const request = formatAcquisitionGuideRequest(guide, deceasedName);
  if (guide.id !== 'bank-balance' && guide.id !== 'securities-balance') return request;

  const emphasizedText = '亡くなった日';
  const start = request.indexOf(`${emphasizedText}の残高証明書`);
  if (start === -1) return request;

  return (
    <>
      {request.slice(0, start)}
      <span className="text-red-700 underline underline-offset-2">{emphasizedText}</span>
      {request.slice(start + emphasizedText.length)}
    </>
  );
};

export const SelectedAcquisitionGuidePrint = ({
  selectedIds,
  currentDate,
  clientName,
  deceasedName,
  personInCharge,
  imageUrls,
}: SelectedAcquisitionGuidePrintProps) => {
  const { company } = useCompanyInfo();
  const selectedSet = new Set(selectedIds);
  const guides = ACQUISITION_GUIDES.filter((guide) => selectedSet.has(guide.id));

  return (
    <main className="hidden print:block guide-selection-print">
      {guides.map((guide) => (
        <section key={guide.id} className="guide-selection-page" data-guide-id={guide.id} data-dense={DENSE_GUIDE_IDS.has(guide.id) || undefined}>
          <header className="guide-selection-header">
            <div>
              <p className="guide-selection-kicker text-xs font-bold tracking-[0.16em]">{guide.kind === 'procedure' ? '相続手続きのご案内' : '相続税申告用・資料取得のご案内'}</p>
              <h1 className="mt-1 text-3xl font-bold text-slate-950">{guide.title}</h1>
              <p className="mt-1 text-sm text-slate-600">{guide.shortDescription}</p>
            </div>
            <div className="text-right text-[10px] leading-relaxed text-slate-500">
              <p>発行日: {currentDate}</p>
              <p className="font-bold text-slate-800">{company.name}</p>
              <p className="text-black">{getFullAddress(company)}</p>
              <p className="text-black">{getContactLine(company)}</p>
              {personInCharge && <p className="text-black">担当: {personInCharge}</p>}
              {clientName && <p>ご依頼者: {clientName} 様</p>}
            </div>
          </header>

          <div className="guide-selection-layout">
            <div className="min-w-0">
              <div className="guide-selection-counter-box">
                <p className="guide-selection-counter-label">窓口・ご担当者の方へ</p>
                {guide.kind !== 'procedure' && <p className="mt-3 text-sm font-bold text-slate-950">
                  必要な枚数: {guide.requiredCopiesLabel ?? `${guide.requiredCopies}枚`}
                </p>}
                <p className="mt-3 border-y border-slate-400 py-3 text-base font-bold leading-relaxed text-slate-950">
                  {renderGuideRequest(guide, deceasedName)}
                </p>
                {guide.requestOptions ? (
                  <dl className="mt-3 grid grid-cols-3 gap-2" aria-label="申込書で選ぶ内容">
                    {guide.requestOptions.map((option) => (
                      <div key={option.label} className="rounded-md border border-slate-400 bg-white px-2 py-2">
                        <dt className="text-[10px] font-bold text-slate-950">{option.label}</dt>
                        <dd className="mt-0.5 text-xs font-extrabold leading-snug text-slate-950">{option.value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                <p className="mt-3 text-xs font-normal leading-relaxed text-black">
                  このページをご確認ください。不明な点がありましたら、発行元の{company.name}
                  {personInCharge ? `（担当：${personInCharge}）` : 'の担当者'}へご連絡ください。連絡先は右上に記載しています。
                </p>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="guide-selection-info-box">
                  <h2><MapPin className="h-4 w-4" aria-hidden="true" />{guide.kind === 'procedure' ? '手続き先' : 'どこで取るか'}</h2>
                  <p>{guide.destination}</p>
                </div>
                <div className="guide-selection-info-box">
                  <h2><UserRoundCheck className="h-4 w-4" aria-hidden="true" />手続きできる方</h2>
                  <p>{guide.requester}</p>
                </div>
              </div>

              <div className="mt-3 guide-selection-info-box">
                <h2><FileCheck2 className="h-4 w-4" aria-hidden="true" />持っていくもの・用意するもの</h2>
                <ul className="guide-selection-bring-list mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
                  {guide.bring.map((item) => <li key={item}><span className="guide-selection-check" aria-hidden="true" />{item}</li>)}
                </ul>
              </div>

              <div className="mt-3 guide-selection-info-box">
                <h2 className="guide-selection-flow-heading"><BookOpenCheck className="h-4 w-4" aria-hidden="true" />手続きの流れ</h2>
                <ol className="mt-2 space-y-1.5">
                  {guide.steps.map((step, stepIndex) => (
                    <li key={step} className="flex gap-2"><span className="guide-selection-step-number">{stepIndex + 1}</span><span>{step}</span></li>
                  ))}
                </ol>
              </div>

              {!DENSE_GUIDE_IDS.has(guide.id) ? <GuideCautions cautions={guide.cautions} /> : null}

            </div>

            <aside>
              <GuideSample guide={guide} imageUrl={imageUrls[guide.id]} />
              <div className="mt-3 rounded-lg border border-slate-400 p-3 text-[10px] leading-relaxed text-slate-700">
                <p className="font-bold text-slate-800">お客様へ</p>
                <p className="mt-1 whitespace-pre-line">{guide.customerNote ?? '手続きの方法、用意するもの、手数料は、役所や会社によって違います。訪問前に公式サイトまたは電話でご確認ください。'}</p>
              </div>
              {guide.myNumberCard && guide.myNumberCard.length > 0 && <div className="mt-3 flex gap-2 rounded-lg border border-slate-400 bg-white p-3 text-[10px] leading-relaxed text-slate-950">
                <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-slate-900" aria-hidden="true" />
                <div><p className="font-bold">マイナンバーカードでの取得</p><ul className="mt-1 space-y-1">{guide.myNumberCard.map((item) => <li key={item}>・{item}</li>)}</ul></div>
              </div>}
              {DENSE_GUIDE_IDS.has(guide.id) ? <GuideCautions cautions={guide.cautions} /> : null}
            </aside>
          </div>

        </section>
      ))}
    </main>
  );
};
