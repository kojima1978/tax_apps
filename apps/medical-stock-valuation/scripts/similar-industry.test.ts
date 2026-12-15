import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateEvaluation } from '../lib/calculations';
import { BenchmarkError, loadValuationBenchmark } from '../lib/similar-industry';
import type { FormData } from '../lib/types';

const baseline: FormData = {
  fiscalYear: '2026', employees: '5', totalAssets: '5', sales: '5',
  currentPeriodNetAsset: 34_800_000, previousPeriodNetAsset: 34_800_000,
  netAssetTaxValue: 34_800_000, currentPeriodProfit: 4_600_000,
  previousPeriodProfit: 4_600_000, previousPreviousPeriodProfit: 4_600_000,
  investors: [{ name: '架空の出資者', amount: 5_000_000 }],
};

// All values are synthetic. They are not a registration of official 2026 data.
const requested = { fiscal_year: '2026', average_stock_price: 500, profit_per_share: 46, net_asset_per_share: 348 };
const prior = { ...requested, fiscal_year: '2024', average_stock_price: 473 };

test('同じ年度の数値を使って評価し、計算式は従来どおり', () => {
  const result = calculateEvaluation({ ...baseline, similarIndustryData: requested });
  assert.equal(result.perShareSimilarIndustryValue, 350);
  assert.equal(result.perShareNetAssetValue, 348);
});

test('計算関数は基準なし・別年度・代替フラグ・0を拒否', () => {
  const cases = [undefined, prior, { ...requested, is_fallback: true, fallback_year: '2024' },
    { ...requested, average_stock_price: 0 }, { ...requested, profit_per_share: 0 },
    { ...requested, net_asset_per_share: -1 }, { ...requested, profit_per_share: Infinity }];
  for (const similarIndustryData of cases) {
    assert.throws(() => calculateEvaluation({ ...baseline, similarIndustryData }), BenchmarkError);
  }
  assert.throws(() => calculateEvaluation({ ...baseline, fiscalYear: undefined, similarIndustryData: requested }), BenchmarkError);
});

test('APIの該当年度データだけを使い、保存済みの数値は使わない', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async (..._args: Parameters<typeof fetch>) => Response.json(requested));
  const result = await loadValuationBenchmark({ ...baseline, similarIndustryData: prior });
  assert.deepEqual(result.similarIndustryData, requested);
  assert.equal(request.mock.calls[0]?.arguments[0], '/medical/api/similar-industry?fiscalYear=2026');
  assert.equal(request.mock.calls[0]?.arguments[1]?.cache, 'no-store');
});

test('未登録・不正・通信失敗時に保存済みの数値で続行しない', async (t) => {
  const saved = { ...baseline, similarIndustryData: requested };
  const cases: Array<[Response | Error, BenchmarkError['kind']]> = [
    [new Response(null, { status: 404 }), 'missing'],
    [new Response(null, { status: 422 }), 'invalid'],
    [new Response(null, { status: 503 }), 'unavailable'],
    [new Error('offline'), 'unavailable'],
    [new Response('invalid JSON'), 'invalid'],
    [Response.json(prior), 'invalid'],
    [Response.json({ ...prior, fiscal_year: '2026', is_fallback: true, fallback_year: '2024' }), 'invalid'],
    [Response.json({ ...requested, average_stock_price: 0, profit_per_share: 0, net_asset_per_share: 0 }), 'invalid'],
  ];
  for (const [reply, kind] of cases) {
    const request = t.mock.method(globalThis, 'fetch', async () => {
      if (reply instanceof Error) throw reply;
      return reply;
    });
    try {
      await assert.rejects(loadValuationBenchmark(saved), (error: unknown) =>
        error instanceof BenchmarkError && error.kind === kind);
    } finally {
      request.mock.restore();
    }
  }
});
