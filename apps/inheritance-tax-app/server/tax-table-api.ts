import { z } from 'zod';
import { TABLE_CONFIG } from '../src/constants';
import { buildTaxTableRows, taxTableValues } from '../src/utils/taxTableRows';
import { checkRegisteredLegalHeirShares, createComposition, familyCompositionSchema, registeredLegalHeirSharesSchema } from './inheritance-tax-api';

const JPY_PER_MAN_YEN = 10_000;
const STEP_JPY = TABLE_CONFIG.STEP * JPY_PER_MAN_YEN;
/** 1回に返す行の上限。A4 1枚に載るのは20行余りなので、余裕を見ても十分。 */
export const TAX_TABLE_MAX_ROWS = 61;

const stepJpySchema = z.number().int().min(STEP_JPY).max(1_000_000_000_000).multipleOf(STEP_JPY, {
  message: `金額は${TABLE_CONFIG.STEP}万円刻みで指定してください。`,
});

const requestSchema = z.object({
  familyComposition: familyCompositionSchema,
  registeredLegalHeirShares: registeredLegalHeirSharesSchema,
  fromEstateValueJpy: stepJpySchema,
  toEstateValueJpy: stepJpySchema,
}).superRefine((value, context) => {
  checkRegisteredLegalHeirShares(value, context);
  const rows = (value.toEstateValueJpy - value.fromEstateValueJpy) / STEP_JPY + 1;
  if (rows < 1) context.addIssue({ code: z.ZodIssueCode.custom, path: ['toEstateValueJpy'], message: 'toEstateValueJpy は fromEstateValueJpy 以上にしてください。' });
  if (rows > TAX_TABLE_MAX_ROWS) context.addIssue({ code: z.ZodIssueCode.custom, path: ['toEstateValueJpy'], message: `一度に返せるのは${TAX_TABLE_MAX_ROWS}行までです。` });
});

const toJpy = (valueInManYen: number) => Math.round(valueInManYen * JPY_PER_MAN_YEN);

/**
 * 早見表（/table）の一部を返す。行は画面の早見表と同じ buildTaxTableRows で作るので、
 * 同じ相続人の構成なら画面の表と数字が一致する。配偶者の税額軽減は法定相続分を取得した前提。
 */
export function calculateTaxTableApi(payload: unknown) {
  const input = requestSchema.parse(payload);
  const values = taxTableValues(input.fromEstateValueJpy / JPY_PER_MAN_YEN, input.toEstateValueJpy / JPY_PER_MAN_YEN);
  const rows = buildTaxTableRows(createComposition(input.familyComposition), values, input.registeredLegalHeirShares);
  return {
    unit: 'JPY' as const,
    stepJpy: STEP_JPY,
    familyComposition: input.familyComposition,
    ...(input.registeredLegalHeirShares ? { registeredLegalHeirSharesApplied: true } : {}),
    rows: rows.map(({ primary, secondary }) => ({
      estateValueJpy: toJpy(primary.estateValue),
      totalTaxJpy: toJpy(primary.totalTax),
      effectiveTaxRate: primary.effectiveTaxRate,
      taxAfterSpouseDeductionJpy: toJpy(primary.taxAfterSpouseDeduction),
      secondary: secondary ? { totalTaxJpy: toJpy(secondary.totalTax), effectiveTaxRate: secondary.effectiveTaxRate } : null,
    })),
  };
}
