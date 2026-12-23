'use client';

import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import ChartContainer from './ChartContainer';
import type { Policy } from '@/types';
import { getActiveMonthlyPremium } from '@/utils/analysisUtils';
import { AXIS_LINE, AXIS_TICK, GRID, buildAgeTicks, formatAgeLabel, formatAxisTick } from '@/utils/chartAxis';
import type { ChartValue } from '@/utils/chartTypes';

const END_AGE = 80;

interface CostChartProps {
  policies: Policy[];
  currentAge: number;
}

const CostChart: React.FC<CostChartProps> = ({ policies, currentAge }) => {
  const data: { age: number; cost: number }[] = [];
  for (let age = currentAge; age <= END_AGE; age++) {
    let totalCost = 0;
    policies.forEach((policy) => {
      totalCost += getActiveMonthlyPremium(policy, age);
    });
    data.push({ age, cost: Math.round(totalCost) });
  }

  return (
    <div className="coverage-chart">
      <div className="coverage-chart-header">
        <div>
          <h3>月額保険料負担の推移</h3>
          <p>現在から{END_AGE}歳までの1か月あたりの保険料。年払は月換算し、一時払は含みません。</p>
        </div>
      </div>
      <ChartContainer height={284}>
        {(width, height) => (
          <BarChart width={width} height={height} data={data} margin={{ top: 8, right: 24, left: 30, bottom: 12 }}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="age" ticks={buildAgeTicks(currentAge, END_AGE)} interval={0} tick={AXIS_TICK} tickLine={false} axisLine={AXIS_LINE} />
            <YAxis
              label={{ value: '月額保険料（円）', angle: -90, position: 'insideLeft', offset: -18, ...AXIS_TICK }}
              tickFormatter={formatAxisTick}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={AXIS_LINE}
              width={72}
            />
            <Tooltip labelFormatter={label => formatAgeLabel(label as number)} formatter={(value: ChartValue) => [`${formatAxisTick(Number(value))}円`, '月額負担']} />
            <Bar dataKey="cost" fill="#f6ad55" />
          </BarChart>
        )}
      </ChartContainer>
    </div>
  );
};

export default CostChart;
