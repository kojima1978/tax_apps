import { isIncomeProtectionPolicyType, type Policy } from '@/types';

// グラフ3つ（死亡保障・受取人ごと・保険料）で共通の軸の書き方
export const AXIS_TICK = { fontSize: 12, fill: '#64748b' };
export const AXIS_LINE = { stroke: '#cbd5e1' };
export const GRID = { stroke: '#e2e8f0', strokeDasharray: '4 6', vertical: false };

export const formatAxisTick = (value: number | string) =>
  Number(value).toLocaleString('ja-JP', { maximumFractionDigits: 0 });

export const formatAgeLabel = (value: number | string) => {
  const age = Number(value);
  if (!Number.isFinite(age)) return `${value}歳`;
  if (Number.isInteger(age)) return `${age}歳`;
  return `${Math.ceil(age)}歳直前`;
};

export const buildAgeTicks = (startAge: number, endAge: number, interval = 5) => {
  const ticks = [startAge];
  const firstTick = Math.ceil(startAge / interval) * interval;
  for (let age = firstTick; age < endAge; age += interval) {
    if (age !== startAge) ticks.push(age);
  }
  if (!ticks.includes(endAge)) ticks.push(endAge);
  return ticks;
};

export const buildCoverageAgePoints = (policies: Policy[], currentAge: number, endAge: number) => {
  const points = new Set<number>();
  for (let age = currentAge; age <= endAge; age++) points.add(age);

  policies.forEach(policy => {
    if (
      !isIncomeProtectionPolicyType(policy.policyType) &&
      policy.policyEndAge !== 999 &&
      policy.policyEndAge > currentAge &&
      policy.policyEndAge <= endAge
    ) {
      points.add(Number((policy.policyEndAge - 0.001).toFixed(3)));
    }
  });

  return [...points].sort((a, b) => a - b);
};
