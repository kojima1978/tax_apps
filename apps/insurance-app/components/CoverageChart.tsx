'use client';

import React, { useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import ChartContainer from './ChartContainer';
import type { Policy } from '@/types';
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

interface CoverageChartProps {
  policies: Policy[];
  currentAge: number;
}

const CoverageTooltip = ({ active, label, payload }: ChartTooltipProps) => {
  if (!active || !payload?.length) return null;

  const items = payload.filter(item => Number(item.value) > 0);

  if (items.length === 0) return null;

  return (
    <div className="coverage-tooltip">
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

const CoverageChart: React.FC<CoverageChartProps> = ({ policies, currentAge }) => {
  const chartPolicies = useMemo(() => getCoverageChartPolicies(policies), [policies]);
  const endAge = 90;

  const chartOrderKey = useMemo(
    () => chartPolicies.map(policy => policy.id).join('|'),
    [chartPolicies],
  );

  const policyColors = useMemo(
    () => buildCoverageColorMap(chartPolicies),
    [chartPolicies],
  );

  const data = useMemo(() => {
    const rows: Record<string, number>[] = [];
    const agePoints = buildCoverageAgePoints(chartPolicies, currentAge, endAge);
    agePoints.forEach((age) => {
      const dataPoint: Record<string, number> = { age };
      chartPolicies.forEach((policy) => {
        dataPoint[policy.id] = getDeathBenefitAtAge(policy, age) / 10000;
      });
      rows.push(dataPoint);
    });
    return rows;
  }, [chartPolicies, currentAge, endAge]);

  const ageTicks = useMemo(() => buildAgeTicks(currentAge, endAge), [currentAge, endAge]);

  const legendItems = chartPolicies.map((policy, index) => ({
    id: policy.id,
    color: policyColors.get(policy.id) ?? COVERAGE_CHART_COLORS[index % COVERAGE_CHART_COLORS.length],
    label: `${policy.companyName} / ${policy.policyType}`,
  }));

  return (
    <div className="coverage-chart">
      <div className="coverage-chart-header">
        <div>
          <h3>死亡保障推移</h3>
          <p>現在から将来の死亡保障額。収入保障は三角形、定期保険など一定額の保障は四角形で積み上げ表示します。</p>
        </div>
      </div>
      <ChartContainer height={284}>
        {(width, height) => (
          <AreaChart
            key={chartOrderKey}
            width={width}
            height={height}
            data={data}
            margin={{ top: 8, right: 24, left: 30, bottom: 12 }}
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
              label={{ value: '保障額（万円）', angle: -90, position: 'insideLeft', offset: -18, ...AXIS_TICK }}
              tickFormatter={formatAxisTick}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={AXIS_LINE}
              width={72}
            />
            <Tooltip
              content={<CoverageTooltip />}
              cursor={{ stroke: '#94a3b8', strokeWidth: 1, strokeDasharray: '4 4' }}
            />
            <Legend
              verticalAlign="top"
              content={() => (
                <ul className="coverage-chart-legend">
                  {legendItems.map(item => (
                    <li key={item.id}>
                      <span style={{ backgroundColor: item.color }} />
                      {item.label}
                    </li>
                  ))}
                </ul>
              )}
            />
            {chartPolicies.map((policy) => {
              const color = policyColors.get(policy.id) ?? COVERAGE_CHART_COLORS[0];
              return (
                <Area
                  key={policy.id}
                  type="linear"
                  dataKey={policy.id}
                  name={`${policy.companyName} / ${policy.policyType}`}
                  stackId="1"
                  stroke={color}
                  fill={color}
                  fillOpacity={0.42}
                  strokeWidth={2}
                  activeDot={{ r: 4, stroke: '#ffffff', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              );
            })}
          </AreaChart>
        )}
      </ChartContainer>
    </div>
  );
};

export default CoverageChart;
