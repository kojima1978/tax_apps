import React from 'react';
import type { Policy, FamilyMember } from '@/types';
import { Activity, CreditCard, Shield } from 'lucide-react';
import { formatWholeManYen } from '@/utils/currencyUtils';
import { calculatePolicyTotals } from '@/utils/policyTotals';

interface SummaryDashboardProps {
  policies: Policy[];
  familyMembers: FamilyMember[];
  currentAge: number | null;
}

const SummaryDashboard: React.FC<SummaryDashboardProps> = ({ policies, familyMembers, currentAge }) => {
  const totals = calculatePolicyTotals(policies, familyMembers, currentAge);
  const monthlyPremiumNote = currentAge === null
    ? '一時払を除外。払込終了判定には生年月日が必要'
    : '一時払・払込終了済みは除外';
  const totalDeathBenefit = currentAge === null ? null : totals.deathBenefit;
  const totalHospBenefit = currentAge === null ? null : totals.hospitalDaily;

  return (
    <div className="dashboard-grid">
      <div className="summary-card">
        <div className="card-header">
          <CreditCard className="icon" />
          <span>現在の月額保険料負担</span>
        </div>
        <div className="card-value">{Math.round(totals.monthlyPremium).toLocaleString()}円</div>
        <div className="card-subtext">
          対象{totals.monthlyPremiumCount}件 / {monthlyPremiumNote}
        </div>
      </div>

      <div className="summary-card">
        <div className="card-header">
          <Shield className="icon" />
          <span>現在の保障額</span>
        </div>
        <div className={`card-value ${totalDeathBenefit === null ? 'card-value-muted' : ''}`}>
          {totalDeathBenefit === null ? '年齢未入力' : formatWholeManYen(totalDeathBenefit)}
        </div>
        <div className="card-subtext card-subtext-two-line">
          <span>試算日時点の概算。</span>
          <span>収入保障系は月額×残存期間で換算</span>
        </div>
      </div>

      <div className="summary-card">
        <div className="card-header">
          <Activity className="icon" />
          <span>現在の入院日額</span>
        </div>
        <div className={`card-value ${totalHospBenefit === null ? 'card-value-muted' : ''}`}>
          {totalHospBenefit === null ? '年齢未入力' : `${totalHospBenefit.toLocaleString()}円`}
        </div>
      </div>
    </div>
  );
};

export default SummaryDashboard;
