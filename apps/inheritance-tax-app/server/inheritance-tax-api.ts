import { z } from 'zod';
import type { Heir, HeirComposition, HeirTaxBreakdown, HeirType, SpouseAcquisitionMode } from '../src/types';
import { calculateDetailedInheritanceTax } from '../src/utils/taxCalculator';
import { getLegalShareRatios } from '../src/utils/taxCore';
import { reapportionTax } from '../src/utils/reapportionTax';

const JPY_PER_MAN_YEN = 10_000;
const INSURANCE_EXEMPTION_PER_LEGAL_HEIR_JPY = 5_000_000;
// 退職手当金等の非課税枠。生命保険金とは別枠で、限度額は同じ「500万円 × 法定相続人数」。
const RETIREMENT_EXEMPTION_PER_LEGAL_HEIR_JPY = 5_000_000;
const CALCULATION_VERSION = 'inheritance-tax-2026.3-gifts';
const TAX_RULE_AS_OF = '2026-01-01';
const rankSchema = z.enum(['none', 'rank1', 'rank2', 'rank3']);
const rankNumber = { none: 0, rank1: 1, rank2: 2, rank3: 3 } as const;
const jpySchema = z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER).multipleOf(JPY_PER_MAN_YEN, {
  message: '金額は1万円単位で指定してください。',
});

// 死亡保険金・死亡退職金の受取人。みなし相続財産は遺産分割の対象ではなく受取人固有の権利なので、
// 誰が受け取るかを指定してもらい、その人の取得額へ直接帰属させる。
// heir の index は familyComposition.heirCount の並び（0始まり）を指す。
const recipientSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('spouse') }),
  z.object({ kind: z.literal('heir'), index: z.number().int().min(0).max(19) }),
  z.object({ kind: z.literal('other') }),
  z.object({
    kind: z.literal('namedOther'),
    id: z.string().trim().min(1).max(100),
    label: z.string().trim().min(1).max(100),
    specialTaxAddition: z.boolean(),
  }),
]);

const deemedAssetSchema = z.object({
  surrenderValueJpy: jpySchema,
  contracts: z.array(z.object({
    deathBenefitJpy: jpySchema,
    recipient: recipientSchema,
  })).max(100),
});

/** 相続人の構成。相続税の計算と早見表の API で共用する。 */
export const familyCompositionSchema = z.object({
  hasSpouse: z.boolean(),
  selectedRank: rankSchema,
  heirCount: z.number().int().min(0).max(20),
}).superRefine((value, context) => {
  if (value.selectedRank === 'none' && value.heirCount !== 0) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['heirCount'], message: 'selectedRankがnoneの場合、heirCountは0にしてください。' });
  }
  if (value.selectedRank !== 'none' && value.heirCount < 1) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['heirCount'], message: '相続順位を指定する場合、heirCountは1以上にしてください。' });
  }
});

/** 配偶者以外の法定相続分（代襲相続など均等でないとき）。相続人番号順で、各値は遺産全体に対する割合。 */
export const registeredLegalHeirSharesSchema = z.array(z.number().finite().positive().max(1)).min(1).max(20).optional();

/** 登録した法定相続分の人数と合計を家族構成と突き合わせる。相続税の計算と早見表の API で共用する。 */
export function checkRegisteredLegalHeirShares(
  value: { familyComposition: z.infer<typeof familyCompositionSchema>; registeredLegalHeirShares?: number[] },
  context: z.RefinementCtx,
) {
  if (!value.registeredLegalHeirShares) return;
  const { hasSpouse, selectedRank, heirCount } = value.familyComposition;
  const total = value.registeredLegalHeirShares.reduce((sum, ratio) => sum + ratio, 0);
  const { others } = getLegalShareRatios(hasSpouse, rankNumber[selectedRank]);
  if (value.registeredLegalHeirShares.length !== heirCount || Math.abs(total - others) > 1e-9) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['registeredLegalHeirShares'], message: '登録した法定相続分の人数と合計を家族構成に合わせてください。' });
  }
}

const requestSchema = z.object({
  estateValueJpy: jpySchema,
  familyComposition: familyCompositionSchema,
  registeredLegalHeirShares: registeredLegalHeirSharesSchema,
  spouseAcquisition: z.union([
    z.object({ mode: z.literal('legal') }),
    z.object({ mode: z.literal('limit160m') }),
    z.object({
      mode: z.literal('custom'),
      value: jpySchema,
      unit: z.literal('jpy'),
    }),
    z.object({
      mode: z.literal('custom'),
      value: z.number().finite().min(0).max(100),
      unit: z.literal('percent'),
    }),
  ]).optional(),
  actualAcquisitionShares: z.object({
    spouse: z.number().finite().min(0).max(1),
    heirs: z.array(z.number().finite().min(0).max(1)).max(20),
    others: z.array(z.object({
      id: z.string().trim().min(1).max(100),
      label: z.string().trim().min(1).max(100),
      share: z.number().finite().min(0).max(1),
      specialTaxAddition: z.boolean(),
    })).max(20).default([]),
  }).optional(),
  specialTaxAdditionTargets: z.object({
    spouse: z.boolean(),
    heirs: z.array(z.boolean()).max(20),
  }).optional(),
  giftAdjustments: z.array(z.object({
    recipient: recipientSchema.refine((recipient) => recipient.kind !== 'other', '贈与の受贈者を特定してください。'),
    additionJpy: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    calendarTaxCreditJpy: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    settlementTaxCreditJpy: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  }).strict()).max(40).default([]),
  lifeInsurance: deemedAssetSchema.optional(),
  // 死亡退職金（退職手当金等）。小規模企業共済などは生存中の解約手当金がB/Sに載るため、
  // 生命保険と同じく「解約返戻金を差し引いて、課税対象の死亡退職金を加える」形で受け取る。
  retirementAllowance: deemedAssetSchema.optional(),
}).superRefine((value, context) => {
  // 受取人の指定が家族構成と食い違うと、帰属先が見つからず黙って按分へ混ざる。
  // 気づけないまま税額だけずれるのを避けるため、ここで弾く。
  const { hasSpouse, selectedRank, heirCount } = value.familyComposition;
  checkRegisteredLegalHeirShares(value, context);
  const checkRecipients = (asset: DeemedAssetInput | undefined, key: 'lifeInsurance' | 'retirementAllowance') => {
    asset?.contracts.forEach((contract, index) => {
      const path = [key, 'contracts', index, 'recipient'];
      if (contract.recipient.kind === 'spouse' && !hasSpouse) {
        context.addIssue({ code: z.ZodIssueCode.custom, path, message: '配偶者がいない構成では受取人に配偶者を指定できません。' });
      }
      if (contract.recipient.kind === 'heir' && (selectedRank === 'none' || contract.recipient.index >= heirCount)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path, message: '受取人の相続人番号が相続人数の範囲外です。' });
      }
    });
  };
  for (const gift of value.giftAdjustments) {
    if ((gift.recipient.kind === 'spouse' && !hasSpouse) || (gift.recipient.kind === 'heir' && (selectedRank === 'none' || gift.recipient.index >= heirCount))) context.addIssue({ code: z.ZodIssueCode.custom, path: ['giftAdjustments'], message: '贈与の受贈者が家族構成と一致しません。' });
  }
  const giftKeys = value.giftAdjustments.map((gift) => JSON.stringify(gift.recipient.kind === 'namedOther' ? ['namedOther',gift.recipient.id] : gift.recipient));
  if (new Set(giftKeys).size !== giftKeys.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ['giftAdjustments'], message: '贈与の受贈者が重複しています。' });
  if (!Number.isSafeInteger(value.estateValueJpy + value.giftAdjustments.reduce((sum, gift) => sum + gift.additionJpy, 0))) context.addIssue({ code: z.ZodIssueCode.custom, message: '贈与加算後の金額が上限を超えています。' });
  checkRecipients(value.lifeInsurance, 'lifeInsurance');
  checkRecipients(value.retirementAllowance, 'retirementAllowance');
  if (value.actualAcquisitionShares) {
    if (value.actualAcquisitionShares.heirs.length !== heirCount) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['actualAcquisitionShares', 'heirs'], message: '相続人ごとの取得割合の人数が家族構成と一致しません。' });
    }
    if (!hasSpouse && value.actualAcquisitionShares.spouse !== 0) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['actualAcquisitionShares', 'spouse'], message: '配偶者がいない場合の配偶者取得割合は0にしてください。' });
    }
    const total = value.actualAcquisitionShares.spouse
      + value.actualAcquisitionShares.heirs.reduce((sum, share) => sum + share, 0)
      + value.actualAcquisitionShares.others.reduce((sum, recipient) => sum + recipient.share, 0);
    if (Math.abs(total - 1) > 0.000001) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['actualAcquisitionShares'], message: '取得割合の合計を1にしてください。' });
    }
  }
  if (value.specialTaxAdditionTargets?.heirs.length !== undefined && value.specialTaxAdditionTargets.heirs.length !== heirCount) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['specialTaxAdditionTargets', 'heirs'], message: '2割加算対象者の人数が家族構成と一致しません。' });
  }
});

export type InheritanceTaxApiRequest = z.infer<typeof requestSchema>;
export type FamilyCompositionInput = z.infer<typeof familyCompositionSchema>;
type DeemedAssetInput = z.infer<typeof deemedAssetSchema>;
type RecipientInput = z.infer<typeof recipientSchema>;

const heirTypeByRank: Record<Exclude<FamilyCompositionInput['selectedRank'], 'none'>, HeirType> = {
  rank1: 'child',
  rank2: 'parent',
  rank3: 'sibling',
};

function createHeirs(type: HeirType, count: number): Heir[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${type}-${index + 1}`,
    type,
    isDeceased: false,
    representatives: [],
  }));
}

export function createComposition(input: FamilyCompositionInput): HeirComposition {
  const heirs = input.selectedRank === 'none' ? [] : createHeirs(heirTypeByRank[input.selectedRank], input.heirCount);
  return {
    hasSpouse: input.hasSpouse,
    selectedRank: input.selectedRank,
    rank1Children: input.selectedRank === 'rank1' ? heirs : [],
    rank2Ascendants: input.selectedRank === 'rank2' ? heirs : [],
    rank3Siblings: input.selectedRank === 'rank3' ? heirs : [],
  };
}

function createSpouseMode(input: InheritanceTaxApiRequest['spouseAcquisition']): SpouseAcquisitionMode {
  if (!input || input.mode === 'legal' || input.mode === 'limit160m') return input ?? { mode: 'legal' };
  return {
    mode: 'custom',
    value: input.unit === 'jpy' ? input.value / JPY_PER_MAN_YEN : input.value,
    unit: input.unit === 'jpy' ? 'amount' : 'percent',
  };
}

/** 受取人を heirBreakdowns の heirId に対応づける。法定相続人以外は null。 */
function recipientHeirId(recipient: RecipientInput, composition: FamilyCompositionInput): string | null {
  if (recipient.kind === 'namedOther') return `other:${recipient.id}`;
  if (recipient.kind === 'spouse') return 'spouse';
  if (recipient.kind === 'heir' && composition.selectedRank !== 'none') {
    return `${heirTypeByRank[composition.selectedRank]}-${recipient.index + 1}`;
  }
  return null;
}

type AmountsByHeirId = Map<string, number>;
const addAmount = (amounts: AmountsByHeirId, heirId: string, value: number) => amounts.set(heirId, (amounts.get(heirId) ?? 0) + value);
const mergeAmounts = (left: AmountsByHeirId, right: AmountsByHeirId): AmountsByHeirId => {
  const merged = new Map(left);
  for (const [heirId, value] of right) addAmount(merged, heirId, value);
  return merged;
};
const sumAmounts = (amounts: AmountsByHeirId) => [...amounts.values()].reduce((sum, value) => sum + value, 0);

/**
 * みなし相続財産（死亡保険金・死亡退職金）の集計。
 *
 * 非課税枠は法定相続人が受け取る分にだけ適用し、各人へは受取額に比例して配分する（相法12条1項5号ロ）。
 * 各人を切り捨てると配分の合計が非課税額に満たないため、不足分は最大剰余法で
 * 小数部の大きい順（同点は受取額の多い順）に1万円ずつ寄せて合計を一致させる。
 */
function summarizeDeemedAsset(
  asset: DeemedAssetInput | undefined,
  exemptionPerLegalHeirJpy: number,
  legalHeirCount: number,
  composition: FamilyCompositionInput,
) {
  const contracts = asset?.contracts ?? [];
  const deathBenefitJpy = contracts.reduce((sum, contract) => sum + contract.deathBenefitJpy, 0);
  const eligibleContracts = contracts.filter((contract) => contract.recipient.kind === 'spouse' || contract.recipient.kind === 'heir');
  const eligibleBenefitJpy = eligibleContracts.reduce((sum, contract) => sum + contract.deathBenefitJpy, 0);
  const nonTaxableLimitJpy = asset ? exemptionPerLegalHeirJpy * legalHeirCount : 0;
  const nonTaxableAmountJpy = Math.min(eligibleBenefitJpy, nonTaxableLimitJpy);

  const nonTaxableUnits = nonTaxableAmountJpy / JPY_PER_MAN_YEN;
  const allocations = eligibleContracts.map((contract) => {
    const exact = eligibleBenefitJpy > 0 ? nonTaxableUnits * (contract.deathBenefitJpy / eligibleBenefitJpy) : 0;
    const units = Math.floor(exact);
    return { contract, units, fraction: exact - units };
  });
  let remainder = nonTaxableUnits - allocations.reduce((sum, allocation) => sum + allocation.units, 0);
  const order = [...allocations].sort((a, b) => (b.fraction - a.fraction) || (b.contract.deathBenefitJpy - a.contract.deathBenefitJpy));
  for (const allocation of order) {
    if (remainder <= 0) break;
    allocation.units += 1;
    remainder -= 1;
  }

  const benefitByHeirId: AmountsByHeirId = new Map();
  const nonTaxableByHeirId: AmountsByHeirId = new Map();
  const taxableByHeirId: AmountsByHeirId = new Map();
  for (const { contract, units } of allocations) {
    const heirId = recipientHeirId(contract.recipient, composition);
    if (!heirId) continue;
    const nonTaxableJpy = units * JPY_PER_MAN_YEN;
    addAmount(benefitByHeirId, heirId, contract.deathBenefitJpy);
    addAmount(nonTaxableByHeirId, heirId, nonTaxableJpy);
    addAmount(taxableByHeirId, heirId, contract.deathBenefitJpy - nonTaxableJpy);
  }
  for (const contract of contracts) {
    if (contract.recipient.kind !== 'namedOther') continue;
    const id = `other:${contract.recipient.id}`;
    addAmount(benefitByHeirId, id, contract.deathBenefitJpy);
    addAmount(taxableByHeirId, id, contract.deathBenefitJpy);
  }

  return {
    surrenderValueJpy: asset?.surrenderValueJpy ?? 0,
    deathBenefitJpy,
    nonTaxableLimitJpy,
    nonTaxableAmountJpy,
    taxableDeathBenefitJpy: deathBenefitJpy - nonTaxableAmountJpy,
    benefitByHeirId,
    nonTaxableByHeirId,
    taxableByHeirId,
  };
}

const toJpy = (valueInManYen: number) => Math.round(valueInManYen * JPY_PER_MAN_YEN);

export function calculateInheritanceTaxApi(payload: unknown) {
  const input = requestSchema.parse(payload);
  const legalHeirCount = (input.familyComposition.hasSpouse ? 1 : 0)
    + (input.familyComposition.selectedRank === 'none' ? 0 : input.familyComposition.heirCount);
  const insurance = summarizeDeemedAsset(input.lifeInsurance, INSURANCE_EXEMPTION_PER_LEGAL_HEIR_JPY, legalHeirCount, input.familyComposition);
  // 死亡退職金も生命保険金と同じ手順で置き換える。非課税枠は生命保険とは別枠で判定する。
  const retirement = summarizeDeemedAsset(input.retirementAllowance, RETIREMENT_EXEMPTION_PER_LEGAL_HEIR_JPY, legalHeirCount, input.familyComposition);
  const giftAdditionByHeirId: AmountsByHeirId = new Map();
  const calendarCredits: AmountsByHeirId = new Map();
  const settlementCredits: AmountsByHeirId = new Map();
  for (const gift of input.giftAdjustments) {
    const id = recipientHeirId(gift.recipient, input.familyComposition);
    if (!id) throw new Error('GIFT_RECIPIENT_NOT_FOUND');
    addAmount(giftAdditionByHeirId, id, gift.additionJpy);
    addAmount(calendarCredits, id, gift.calendarTaxCreditJpy);
    addAmount(settlementCredits, id, gift.settlementTaxCreditJpy);
  }
  const giftAdditionJpy = sumAmounts(giftAdditionByHeirId);
  const adjustedEstateValueJpy = Math.max(
    0,
    input.estateValueJpy + giftAdditionJpy
      - insurance.surrenderValueJpy + insurance.taxableDeathBenefitJpy
      - retirement.surrenderValueJpy + retirement.taxableDeathBenefitJpy,
  );

  // 受取人を特定できた給付金は本人の取得額へ直接帰属させる。
  // 相続税の総額は課税価格の合計額から決まるので変わらない。変わるのは各人の取得額と、
  // そこから決まる按分税額・2割加算・配偶者の税額軽減。
  const deemedTaxableByHeirId = mergeAmounts(insurance.taxableByHeirId, retirement.taxableByHeirId);
  const divisibleEstateJpy = Math.max(0, adjustedEstateValueJpy - sumAmounts(deemedTaxableByHeirId) - giftAdditionJpy);

  const composition = createComposition(input.familyComposition);
  const spouseMode = createSpouseMode(input.spouseAcquisition);
  const baseResult = calculateDetailedInheritanceTax(adjustedEstateValueJpy / JPY_PER_MAN_YEN, composition, spouseMode, input.registeredLegalHeirShares);
  // 基礎控除以下でも、精算課税の還付先を消さない。
  if (input.giftAdjustments.length && !baseResult.heirBreakdowns.length) {
    const { spouse: spouseRatio } = getLegalShareRatios(input.familyComposition.hasSpouse, rankNumber[input.familyComposition.selectedRank]);
    const empty = (heirId: string, type: HeirType, label: string, legalShareRatio: number): HeirTaxBreakdown => ({ heirId, type, label, legalShareRatio, legalShareAmount: 0, taxOnShare: 0, acquisitionAmount: 0, proportionalTax: 0, surchargeAmount: 0, spouseDeduction: 0, finalTax: 0 });
    if (input.familyComposition.hasSpouse) baseResult.heirBreakdowns.push(empty('spouse', 'spouse', '配偶者', spouseRatio));
    if (input.familyComposition.selectedRank !== 'none') {
      const type = heirTypeByRank[input.familyComposition.selectedRank];
      for (let index = 0; index < input.familyComposition.heirCount; index++) {
        const ratio = input.registeredLegalHeirShares?.[index] ?? (1 - spouseRatio) / input.familyComposition.heirCount;
        baseResult.heirBreakdowns.push(empty(`${type}-${index + 1}`, type, `相続人${index + 1}`, ratio));
      }
    }
  }
  const otherRecipients = new Map<string, { label: string; share: number; specialTaxAddition: boolean }>(
    (input.actualAcquisitionShares?.others ?? []).map((recipient) => [`other:${recipient.id}`, recipient]),
  );
  for (const contract of [...(input.lifeInsurance?.contracts ?? []), ...(input.retirementAllowance?.contracts ?? [])]) {
    const recipient = contract.recipient;
    if (recipient.kind !== 'namedOther' || contract.deathBenefitJpy === 0) continue;
    const id = `other:${recipient.id}`;
    if (!otherRecipients.has(id)) otherRecipients.set(id, { ...recipient, share: 0 });
  }
  for (const gift of input.giftAdjustments) {
    if (gift.recipient.kind === 'namedOther') {
      const id = `other:${gift.recipient.id}`;
      if (!otherRecipients.has(id)) otherRecipients.set(id, { ...gift.recipient, share: 0 });
    }
  }
  for (const [heirId, recipient] of otherRecipients) {
    baseResult.heirBreakdowns.push({
      heirId,
      label: recipient.label,
      // 計算内部では既存の型へ合わせる。API応答では下で other として返す。
      type: 'child',
      legalShareRatio: 0,
      legalShareAmount: 0,
      taxOnShare: 0,
      acquisitionAmount: 0,
      proportionalTax: 0,
      surchargeAmount: 0,
      spouseDeduction: 0,
      finalTax: 0,
    });
  }
  const result = reapportionTax(
    baseResult,
    divisibleEstateJpy / JPY_PER_MAN_YEN,
    composition,
    spouseMode,
    (breakdowns: HeirTaxBreakdown[]) => {
      if (input.actualAcquisitionShares) {
        for (const breakdown of breakdowns) {
          const other = otherRecipients.get(breakdown.heirId ?? '');
          const share = other?.share ?? (breakdown.type === 'spouse'
            ? input.actualAcquisitionShares.spouse
            : input.actualAcquisitionShares.heirs[Math.max(0, Number(breakdown.heirId?.split('-').at(-1) ?? 1) - 1)] ?? 0);
          breakdown.acquisitionAmount = divisibleEstateJpy / JPY_PER_MAN_YEN * share;
        }
      }
      for (const breakdown of breakdowns) {
        if (!input.actualAcquisitionShares && otherRecipients.has(breakdown.heirId ?? '')) breakdown.acquisitionAmount = 0;
        breakdown.acquisitionAmount += ((deemedTaxableByHeirId.get(breakdown.heirId ?? '') ?? 0) + (giftAdditionByHeirId.get(breakdown.heirId ?? '') ?? 0)) / JPY_PER_MAN_YEN;
      }
    },
    // 按分の分母は課税価格の合計額
    () => adjustedEstateValueJpy / JPY_PER_MAN_YEN,
    input.specialTaxAdditionTargets || otherRecipients.size ? (breakdown) => {
      const other = otherRecipients.get(breakdown.heirId ?? '');
      if (other) return other.specialTaxAddition;
      if (!input.specialTaxAdditionTargets) return breakdown.type !== 'spouse' && input.familyComposition.selectedRank === 'rank3';
      return breakdown.type === 'spouse'
        ? input.specialTaxAdditionTargets?.spouse ?? false
        : input.specialTaxAdditionTargets?.heirs[Math.max(0, Number(breakdown.heirId?.split('-').at(-1) ?? 1) - 1)] ?? false;
    } : undefined,
    (heir) => Math.min(Math.max(0, heir.proportionalTax + heir.surchargeAmount), (calendarCredits.get(heir.heirId ?? '') ?? 0) / JPY_PER_MAN_YEN),
  );

  const deemedBenefitByHeirId = mergeAmounts(insurance.benefitByHeirId, retirement.benefitByHeirId);
  const deemedNonTaxableByHeirId = mergeAmounts(insurance.nonTaxableByHeirId, retirement.nonTaxableByHeirId);

  const giftsOf = (heir: HeirTaxBreakdown) => {
    const id = heir.heirId ?? '';
    const requestedCalendar = calendarCredits.get(id) ?? 0;
    const calendarGiftCreditJpy = Math.min(toJpy(heir.proportionalTax + heir.surchargeAmount), requestedCalendar);
    const requestedSettlement = settlementCredits.get(id) ?? 0;
    const beforeSettlement = toJpy(heir.finalTax);
    const settlementGiftCreditJpy = Math.min(beforeSettlement, requestedSettlement);
    return { giftAdditionJpy: giftAdditionByHeirId.get(id) ?? 0, calendarGiftCreditJpy, unusedCalendarGiftCreditJpy: requestedCalendar - calendarGiftCreditJpy, settlementGiftCreditJpy, giftTaxRefundJpy: requestedSettlement - settlementGiftCreditJpy, finalTaxJpy: beforeSettlement - settlementGiftCreditJpy };
  };
  const totalInheritanceTaxJpy = result.heirBreakdowns.reduce((sum, heir) => sum + giftsOf(heir).finalTaxJpy, 0);
  return {
    ...(input.registeredLegalHeirShares ? { registeredLegalHeirSharesApplied: true } : {}),
    giftAdjustmentsApplied: true,
    giftAdditionJpy,
    calendarGiftCreditJpy: result.heirBreakdowns.reduce((sum, heir) => sum + giftsOf(heir).calendarGiftCreditJpy, 0),
    settlementGiftCreditJpy: result.heirBreakdowns.reduce((sum, heir) => sum + giftsOf(heir).settlementGiftCreditJpy, 0),
    giftTaxRefundJpy: result.heirBreakdowns.reduce((sum, heir) => sum + giftsOf(heir).giftTaxRefundJpy, 0),
    schemaVersion: '1.0',
    calculationVersion: CALCULATION_VERSION,
    taxRuleAsOf: TAX_RULE_AS_OF,
    calculatedAt: new Date().toISOString(),
    acquisitionAllocationMode: input.actualAcquisitionShares ? 'ACTUAL' : 'LEGAL',
    unit: 'JPY',
    familyComposition: input.familyComposition,
    legalHeirCount,
    inputEstateValueJpy: input.estateValueJpy,
    estateValueJpy: toJpy(result.estateValue),
    divisibleEstateJpy,
    insuranceSurrenderValueJpy: insurance.surrenderValueJpy,
    insuranceDeathBenefitJpy: insurance.deathBenefitJpy,
    insuranceNonTaxableLimitJpy: insurance.nonTaxableLimitJpy,
    insuranceNonTaxableAmountJpy: insurance.nonTaxableAmountJpy,
    insuranceTaxableDeathBenefitJpy: insurance.taxableDeathBenefitJpy,
    retirementSurrenderValueJpy: retirement.surrenderValueJpy,
    retirementDeathBenefitJpy: retirement.deathBenefitJpy,
    retirementNonTaxableLimitJpy: retirement.nonTaxableLimitJpy,
    retirementNonTaxableAmountJpy: retirement.nonTaxableAmountJpy,
    retirementTaxableDeathBenefitJpy: retirement.taxableDeathBenefitJpy,
    basicDeductionJpy: toJpy(result.basicDeduction),
    taxableEstateJpy: toJpy(result.taxableAmount),
    totalTaxBeforeDeductionsJpy: toJpy(result.totalTax),
    totalInheritanceTaxJpy,
    effectiveTaxRateBeforeDeductions: result.effectiveTaxRate,
    effectiveTaxRate: result.estateValue > 0 ? totalInheritanceTaxJpy / toJpy(result.estateValue) * 100 : 0,
    heirs: result.heirBreakdowns.map((heir) => ({
      id: heir.heirId ?? null,
      label: heir.label,
      type: heir.heirId?.startsWith('other:') ? 'other' : heir.type,
      legalShareRatio: heir.legalShareRatio,
      legalShareAmountJpy: toJpy(heir.legalShareAmount),
      taxOnLegalShareJpy: toJpy(heir.taxOnShare),
      acquisitionAmountJpy: toJpy(heir.acquisitionAmount),
      deemedBenefitJpy: deemedBenefitByHeirId.get(heir.heirId ?? '') ?? 0,
      deemedNonTaxableJpy: deemedNonTaxableByHeirId.get(heir.heirId ?? '') ?? 0,
      deemedTaxableJpy: deemedTaxableByHeirId.get(heir.heirId ?? '') ?? 0,
      proportionalTaxJpy: toJpy(heir.proportionalTax),
      surchargeAmountJpy: toJpy(heir.surchargeAmount),
      taxBeforeDeductionsJpy: toJpy(heir.proportionalTax + heir.surchargeAmount),
      spouseDeductionJpy: toJpy(heir.spouseDeduction),
      ...giftsOf(heir),
    })),
  };
}

export function parseInheritanceTaxApiRequest(payload: unknown) {
  return requestSchema.safeParse(payload);
}
