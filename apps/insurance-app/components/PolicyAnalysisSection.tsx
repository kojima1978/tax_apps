import React from 'react';
import type { Policy, FamilyMember, EvaluationOverride } from '@/types';
import { FileSearch } from 'lucide-react';
import BeneficiaryCoverageSection from '@/components/BeneficiaryCoverageSection';
import InsuranceTypeOverview from '@/components/InsuranceTypeOverview';
import PolicyAnalysisCard from '@/components/PolicyAnalysisCard';
import PrintPageNumber from '@/components/PrintPageNumber';
import { getPolicyCurrentAge } from '@/utils/policyTotals';
import { policyPrintPageKey } from '@/utils/printPages';
import type { PrintPageKey } from '@/utils/printPages';
import { sectionPanelClassName, type CaseSectionKey } from '@/utils/caseSections';

/** 個別分析カードの位置。証券一覧と目次からここへ飛ぶ */
export const analysisCardId = (policyId: string) => `policy-analysis-${policyId}`;

interface PolicyAnalysisSectionProps {
  caseId: string;
  policies: Policy[];
  currentAge: number;
  familyMembers: FamilyMember[];
  onUpdateNote: (policyId: string, note: string) => void;
  onUpdateEvaluations: (policyId: string, overrides: EvaluationOverride[]) => void;
  /** サイドバーで選択中のセクション(このコンポーネントは3セクション分を持つ) */
  activeSection: CaseSectionKey;
  printPageKeys: PrintPageKey[];
}

const PolicyAnalysisSection: React.FC<PolicyAnalysisSectionProps> = ({
  caseId,
  policies,
  currentAge,
  familyMembers,
  onUpdateNote,
  onUpdateEvaluations,
  activeSection,
  printPageKeys,
}) => {
  if (policies.length === 0) return null;

  const hasBeneficiaryPage = policies.some(policy => policy.deathBenefitDisease > 0);
  const isPrintSelected = (key: PrintPageKey) => printPageKeys.includes(key);
  const selectedPolicyKeys = policies
    .map(policy => policyPrintPageKey(policy.id))
    .filter(isPrintSelected);
  const hasSelectedAnalysisPage = isPrintSelected('beneficiary')
    || isPrintSelected('overview')
    || selectedPolicyKeys.length > 0;

  return (
    <div className={`analysis-section${hasSelectedAnalysisPage ? '' : ' print-excluded'}`}>
      {hasBeneficiaryPage && (
        <div className={sectionPanelClassName(
          'beneficiary',
          activeSection,
          `beneficiary-print-page print-page${isPrintSelected('beneficiary') ? '' : ' print-excluded'}`,
        )}>
          <BeneficiaryCoverageSection
            policies={policies}
            familyMembers={familyMembers}
            currentAge={currentAge}
          />
          <PrintPageNumber pageKey="beneficiary" />
        </div>
      )}

      <div className={sectionPanelClassName(
        'overview',
        activeSection,
        `type-overview-print-page print-page${isPrintSelected('overview') ? '' : ' print-excluded'}`,
      )}>
        <InsuranceTypeOverview caseId={caseId} policies={policies} familyMembers={familyMembers} currentAge={currentAge} />
        <PrintPageNumber pageKey="overview" />
      </div>

      <div className={sectionPanelClassName(
        'analysis',
        activeSection,
        `individual-analysis${selectedPolicyKeys.length > 0 ? '' : ' print-excluded'}`,
      )}>
        <h3 className="analysis-section-title">
          <FileSearch size={20} />
          個々の保険の分析
        </h3>

        {policies.length > 1 && (
          <nav className="analysis-index no-print" aria-label="証券ごとの分析の目次">
            {policies.map((policy, index) => (
              <button
                key={policy.id}
                type="button"
                onClick={() => document.getElementById(analysisCardId(policy.id))?.scrollIntoView()}
              >
                <span className="analysis-index-number">{index + 1}</span>
                {policy.companyName} {policy.policyType}
              </button>
            ))}
          </nav>
        )}

        <div className="analysis-cards-list">
          {policies.map(policy => {
            const pageKey = policyPrintPageKey(policy.id);
            const selectedIndex = selectedPolicyKeys.indexOf(pageKey);
            return (
              <div
                key={policy.id}
                id={analysisCardId(policy.id)}
                className={[
                  'analysis-card-page',
                  'print-page',
                  isPrintSelected(pageKey) ? '' : 'print-excluded',
                  selectedIndex === 0 ? 'is-first-selected-print-policy' : '',
                ].filter(Boolean).join(' ')}
              >
                <PolicyAnalysisCard
                  policy={policy}
                  currentAge={getPolicyCurrentAge(policy, familyMembers, currentAge) ?? currentAge}
                  familyMembers={familyMembers}
                  onUpdateNote={onUpdateNote}
                  onUpdateEvaluations={onUpdateEvaluations}
                />
                <PrintPageNumber pageKey={pageKey} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default PolicyAnalysisSection;
