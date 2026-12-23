'use client';

import React, { useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Users, AlertTriangle } from 'lucide-react';
import type { Policy, FamilyMember } from '@/types';
import type { ChartTooltipProps } from '@/utils/chartTypes';
import {
  AXIS_LINE,
  AXIS_TICK,
  GRID,
  buildAgeTicks,
  buildCoverageAgePoints,
  formatAgeLabel,
  formatAxisTick,
} from '@/utils/chartAxis';
import {
  COVERAGE_CHART_COLORS,
  buildCoverageColorMap,
  getCoverageChartPolicies,
  getDeathBenefitAtAge,
} from '@/utils/analysisUtils';
import { alignPoliciesToHolderAge, sumCurrentDeathBenefitShares } from '@/utils/policyTotals';
import { allocatePercentage, getBeneficiaryAllocations } from '@/utils/beneficiaryUtils';

interface BeneficiaryCoverageSectionProps {
  policies: Policy[];
  familyMembers: FamilyMember[];
  currentAge: number;
}

interface BeneficiaryGroup {
  key: string;
  label: string;
  isUnspecified: boolean;
  policies: AllocatedPolicy[];
}

interface AllocatedPolicy {
  policy: Policy;
  percentage: number;
  dataKey: string;
}

const BeneficiaryTooltip = ({ active, label, payload }: ChartTooltipProps) => {
  if (!active || !payload?.length) return null;
  const items = payload.filter(item => Number(item.value) > 0);
  if (items.length === 0) return null;

  return (
    <div className="coverage-tooltip coverage-tooltip-compact">
      <div className="coverage-tooltip-age">{formatAgeLabel(label ?? '')}</div>
      <div className="coverage-tooltip-list">
        {items.map(item => (
          <div key={item.dataKey} className="coverage-tooltip-row">
            <span className="coverage-tooltip-dot" style={{ backgroundColor: item.color }} />
            <span className="coverage-tooltip-name">
              {item.name}
            </span>
            <strong>{formatAxisTick(Number(item.value))}万円</strong>
          </div>
        ))}
      </div>
    </div>
  );
};

const BeneficiaryCoverageSection: React.FC<BeneficiaryCoverageSectionProps> = ({
  policies,
  familyMembers,
  currentAge,
}) => {
  const endAge = 90;
  // 全体グラフと同じ順序・色割当を使い、グラフ間の対応を揃える
  // 横軸は本人の年齢なので、証券の年齢もそろえてから描く
  const chartPolicies = useMemo(
    () => getCoverageChartPolicies(alignPoliciesToHolderAge(policies, familyMembers, currentAge)),
    [policies, familyMembers, currentAge],
  );
  const policyColors = useMemo(() => buildCoverageColorMap(chartPolicies), [chartPolicies]);
  const ageTicks = useMemo(() => buildAgeTicks(currentAge, endAge), [currentAge, endAge]);

  const groups = useMemo<BeneficiaryGroup[]>(() => {
    const byBeneficiary = new Map<string, AllocatedPolicy[]>();
    chartPolicies.forEach(policy => {
      const allocations = getBeneficiaryAllocations(policy);
      if (allocations.length === 0) {
        byBeneficiary.set('', [
          ...(byBeneficiary.get('') ?? []),
          { policy, percentage: 100, dataKey: `${policy.id}::__unspecified__` },
        ]);
        return;
      }
      allocations.forEach(allocation => {
        const key = allocation.beneficiaryId;
        byBeneficiary.set(key, [
          ...(byBeneficiary.get(key) ?? []),
          {
            policy,
            percentage: allocation.percentage,
            dataKey: `${policy.id}::${allocation.beneficiaryId}`,
          },
        ]);
      });
    });

    const ordered: BeneficiaryGroup[] = [];
    familyMembers.forEach(member => {
      const list = byBeneficiary.get(member.id);
      if (!list) return;
      ordered.push({
        key: member.id,
        label: `${member.relationship || '続柄未入力'}: ${member.name || '氏名未入力'}`,
        isUnspecified: false,
        policies: list,
      });
    });

    const knownIds = new Set(familyMembers.map(member => member.id));
    const unspecified = [...byBeneficiary.entries()]
      .filter(([key]) => !key || !knownIds.has(key))
      .flatMap(([, list]) => list);
    if (unspecified.length > 0) {
      ordered.push({
        key: '__unspecified__',
        label: '受取人未指定',
        isUnspecified: true,
        policies: unspecified,
      });
    }
    return ordered;
  }, [chartPolicies, familyMembers]);

  if (groups.length === 0) return null;

  const buildGroupData = (groupPolicies: AllocatedPolicy[]) => {
    const rows: Record<string, number>[] = [];
    const agePoints = buildCoverageAgePoints(groupPolicies.map(item => item.policy), currentAge, endAge);
    agePoints.forEach((age) => {
      const row: Record<string, number> = { age };
      groupPolicies.forEach(({ policy, percentage, dataKey }) => {
        row[dataKey] = allocatePercentage(getDeathBenefitAtAge(policy, age), percentage) / 10000;
      });
      rows.push(row);
    });
    return rows;
  };

  return (
    <div className="beneficiary-coverage-section">
      <h3 className="analysis-section-title">
        <Users size={20} />
        受取人ごとの死亡保障推移
      </h3>
      <p className="bcs-subtitle">万一の際に各受取人が受け取れる死亡保障の合計と、年齢による推移</p>

      <div className="bcs-grid">
        {groups.map(group => {
          const data = buildGroupData(group.policies);
          const currentTotal = sumCurrentDeathBenefitShares(
            group.policies.map(({ policy, percentage }) => ({ policyId: policy.id, percentage })),
            policies,
            familyMembers,
            currentAge,
          );

          return (
            <div key={group.key} className={`bcs-card ${group.isUnspecified ? 'bcs-card-unspecified' : ''}`}>
              <div className="bcs-card-header">
                <span className="bcs-card-name">
                  {group.isUnspecified && <AlertTriangle size={14} />}
                  {group.label}
                </span>
                <span className="bcs-card-count">{group.policies.length}件</span>
              </div>
              <div className="bcs-amount">
                {Math.round(currentTotal / 10000).toLocaleString()}
                <span className="bcs-amount-unit">万円（現在）</span>
              </div>

              <ResponsiveContainer width="100%" height={180}>
                <AreaChart
                  key={group.policies.map(item => item.dataKey).join('|')}
                  data={data}
                  margin={{ top: 4, right: 8, left: -4, bottom: 0 }}
                >
                  <CartesianGrid {...GRID} />
                  <XAxis
                    dataKey="age"
                    type="number"
                    domain={[currentAge, endAge]}
                    ticks={ageTicks}
                    tick={AXIS_TICK}
                    tickLine={false}
                    axisLine={AXIS_LINE}
                  />
                  <YAxis
                    tick={AXIS_TICK}
                    tickLine={false}
                    axisLine={AXIS_LINE}
                    tickFormatter={formatAxisTick}
                    width={52}
                  />
                  <Tooltip
                    content={<BeneficiaryTooltip />}
                    cursor={{ stroke: '#94a3b8', strokeWidth: 1, strokeDasharray: '4 4' }}
                  />
                  {group.policies.map(({ policy, percentage, dataKey }) => {
                    const color = policyColors.get(policy.id) ?? COVERAGE_CHART_COLORS[0];
                    return (
                      <Area
                        key={dataKey}
                        type="linear"
                        dataKey={dataKey}
                        name={`${policy.companyName} / ${policy.policyType}（${percentage.toLocaleString('ja-JP')}%）`}
                        stackId="1"
                        stroke={color}
                        fill={color}
                        fillOpacity={0.42}
                        strokeWidth={2}
                        activeDot={{ r: 3, stroke: '#ffffff', strokeWidth: 2 }}
                        isAnimationActive={false}
                      />
                    );
                  })}
                </AreaChart>
              </ResponsiveContainer>

              <ul className="bcs-legend">
                {group.policies.map(({ policy, percentage, dataKey }) => (
                  <li key={dataKey}>
                    <span style={{ backgroundColor: policyColors.get(policy.id) ?? COVERAGE_CHART_COLORS[0] }} />
                    {policy.companyName} / {policy.policyType}（{percentage.toLocaleString('ja-JP')}%）
                  </li>
                ))}
              </ul>
              {group.isUnspecified && (
                <p className="bcs-unspecified-note">受取人が指定されていません。証券編集で受取人の設定をご検討ください。</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default BeneficiaryCoverageSection;
