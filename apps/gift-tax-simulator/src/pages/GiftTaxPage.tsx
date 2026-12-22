import PageLayout from '@/components/PageLayout';
import InputSection from '@/components/InputSection';
import ResultSection from '@/components/ResultSection';
import { useGiftForm } from '@/hooks/useGiftForm';
import { calculateAllPatterns } from '@/lib/tax-calculation';

export default function GiftTaxPage() {
  const { input, results, errorMsg } = useGiftForm(calculateAllPatterns);

  return (
    <PageLayout className="gift-sim-page">
      <InputSection input={input} errorMsg={errorMsg} />
      <ResultSection results={results} giftType={input.giftType} />
    </PageLayout>
  );
}
