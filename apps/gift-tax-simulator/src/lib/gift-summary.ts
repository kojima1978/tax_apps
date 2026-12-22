import { findOptimalIndex } from './tax-calculation';

export type GiftPlan = {
    /** 「4年分割」のような案の名前 */
    label: string;
    /** 贈与の回数（＝分割年数） */
    times: number;
    totalTax: number;
    effectiveRate: number;
};

export type GiftSummary = {
    lead: string;
    heading: string;
    totalTax: number;
    savings: number;
    filingCount: number;
    effectiveRate: number;
};

/** 納める税額が無ければ申告は要らない（基礎控除以下のほか、超えた分が1,000円未満のときも0円） */
export const countFilings = (totalTax: number, times: number): number =>
    totalTax === 0 ? 0 : times;

/**
 * 結果の先頭に出す要点。plans の先頭を「分割しない案」として比べる。
 */
export const summarizeGiftPlans = (plans: GiftPlan[]): GiftSummary => {
    const baseline = plans[0];
    const optimalIndex = findOptimalIndex(plans);
    const plan = plans[optimalIndex] ?? baseline;

    return {
        ...(optimalIndex < 0
            ? { lead: '試算結果', heading: '分割しなくても税額は0円' }
            : { lead: '試算上の最小税額', heading: plan.label }),
        totalTax: plan.totalTax,
        savings: baseline.totalTax - plan.totalTax,
        filingCount: countFilings(plan.totalTax, plan.times),
        effectiveRate: plan.effectiveRate,
    };
};
