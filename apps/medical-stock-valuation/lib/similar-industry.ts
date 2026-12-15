import type { FormData, SimilarIndustryData } from './types';

export type BenchmarkForm = FormData & { fiscalYear: string; similarIndustryData: SimilarIndustryData };

type BenchmarkErrorKind = 'missing' | 'unavailable' | 'invalid' | 'year-required';

export class BenchmarkError extends Error {
  readonly kind: BenchmarkErrorKind;

  constructor(kind: BenchmarkErrorKind) {
    super({
      missing: '選択した年度の類似業種データは未登録です。該当年度の数値を登録してください。',
      unavailable: '類似業種データを取得できませんでした。時間をおいて再試行してください。',
      invalid: '選択した年度の類似業種データを確認できません。年度と登録値を確認してください。',
      'year-required': '入力画面で評価年度を選択してください。',
    }[kind]);
    this.kind = kind;
  }
}

export function isEvaluationYear(year: unknown): year is string {
  return typeof year === 'string' && /^\d{4}$/.test(year);
}

function isPositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function isBenchmarkForYear(value: unknown, year: unknown): value is SimilarIndustryData {
  if (!isEvaluationYear(year) || typeof value !== 'object' || value === null) return false;
  const data = value as Record<string, unknown>;
  return data.fiscal_year === year && !data.is_fallback && !data.fallback_year
    && isPositive(data.average_stock_price) && isPositive(data.profit_per_share)
    && isPositive(data.net_asset_per_share);
}

export function requireBenchmark(formData: FormData): SimilarIndustryData {
  if (!isEvaluationYear(formData.fiscalYear)) throw new BenchmarkError('year-required');
  if (!isBenchmarkForYear(formData.similarIndustryData, formData.fiscalYear)) {
    throw new BenchmarkError('invalid');
  }
  return formData.similarIndustryData;
}

export async function loadBenchmark(year: unknown, signal?: AbortSignal): Promise<SimilarIndustryData> {
  if (!isEvaluationYear(year)) throw new BenchmarkError('year-required');
  let response: Response;
  try {
    response = await fetch(`/medical/api/similar-industry?fiscalYear=${year}`, { cache: 'no-store', signal });
  } catch {
    throw new BenchmarkError('unavailable');
  }
  if (response.status === 404) throw new BenchmarkError('missing');
  if (response.status === 422) throw new BenchmarkError('invalid');
  if (!response.ok) throw new BenchmarkError('unavailable');
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new BenchmarkError('invalid');
  }
  if (!isBenchmarkForYear(data, year)) throw new BenchmarkError('invalid');
  return data;
}

export async function loadValuationBenchmark(formData: FormData, signal?: AbortSignal): Promise<BenchmarkForm> {
  const fiscalYear = formData.fiscalYear;
  if (!isEvaluationYear(fiscalYear)) throw new BenchmarkError('year-required');
  // 再計算では保存・インポート時の基準値を使わず、選択年度を照会し直す。
  const similarIndustryData = await loadBenchmark(fiscalYear, signal);
  return { ...formData, fiscalYear, similarIndustryData };
}
