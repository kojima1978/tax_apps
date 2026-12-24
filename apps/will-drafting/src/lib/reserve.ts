import { activeShares, amountProblem, dispositionOfAsset, portionOf, resolveRecipients, wholeDisposition } from './allocation';
import { yearsBefore } from './dates';
import { add, compare, frac, mul, sub, ZERO, type Fraction } from './fraction';
import type { HeirResult } from './heirs';
import type { CaseBody, Gift } from './schema';

/** 遺留分の試算（民法1043〜1046条）。SPEC 4.4。金額は分数のまま持ち、画面へ出すときに1回だけ切り捨てる。 */

export interface ReserveRow {
  personId: string;
  isHeir: boolean;
  share: Fraction;
  reserve: Fraction;
  /** 遺留分額 */
  reserveAmount: Fraction;
  /** 遺言で受け取る財産（代償金・負担・配偶者居住権を足し引きした後） */
  received: Fraction;
  /** 特別受益にあたる贈与 */
  gifts: Fraction;
  /** 遺言で決めていない財産のうち、法定相続分 */
  undecided: Fraction;
  debts: Fraction;
  /** 不足額。0以下は不足なし */
  shortage: Fraction;
}

export type DebtRule = 'will' | 'all' | 'ratio' | 'legal';

export interface ReserveResult {
  /** 計算できない理由。1つでもあれば不足額を出さない */
  blockers: string[];
  assetTotal: Fraction;
  giftTotal: Fraction;
  debtTotal: Fraction;
  base: Fraction;
  debtRule: DebtRule;
  rows: ReserveRow[];
}

/** 贈与を基礎財産に入れるか。auto は相手と時期から決める */
export function isGiftInBase(gift: Gift, isHeir: boolean, today: string): boolean {
  if (gift.includeInBase !== 'auto') return gift.includeInBase === 'yes';
  if (!gift.date) return false;
  return isHeir ? gift.specialBenefit && gift.date >= yearsBefore(today, 10) : gift.date >= yearsBefore(today, 1);
}

export function computeReserve(body: CaseBody, heirResult: HeirResult, today: string): ReserveResult {
  const heirs = new Map(heirResult.heirs.map((heir) => [heir.personId, heir]));
  const blockers: string[] = [];
  const received = new Map<string, Fraction>();
  const credit = (personId: string, amount: Fraction) => received.set(personId, add(received.get(personId) ?? ZERO, amount));

  if (heirResult.status === 'manual' && heirResult.heirs.length === 0 && !heirResult.manualReasons.includes('相続人が1人もいない')) {
    blockers.push('法定相続分と遺留分の割合が手入力されていないため');
  }
  if (body.assets.length === 0) blockers.push('財産が入力されていないため');
  if (body.assets.some((asset) => asset.value === null)) blockers.push('未評価の財産があるため');
  if (body.debts.some((debt) => debt.balance === null)) blockers.push('残高が空の債務があるため');
  if (body.gifts.some((gift) => gift.amount === null)) blockers.push('金額が空の贈与があるため');
  if (body.gifts.some((gift) => gift.personId === null)) blockers.push('相手が選ばれていない贈与があるため');
  if (body.gifts.some((gift) => gift.includeInBase === 'auto' && !gift.date)) blockers.push('時期が空の贈与があるため');

  // 配偶者居住権は、その分だけ建物・敷地の価値を減らし、配偶者へ足す
  const residence = body.provisions.residence;
  const residenceOf = new Map<string, Fraction>();
  if (residence.enabled && residence.personId) {
    for (const [assetId, value] of [[residence.buildingAssetId, residence.buildingValue], [residence.landAssetId, residence.landValue]] as const) {
      if (!assetId) continue;
      if (value === null) blockers.push('配偶者居住権の評価額が空のため');
      residenceOf.set(assetId, add(residenceOf.get(assetId) ?? ZERO, frac(value ?? 0)));
    }
  }

  const whole = wholeDisposition(body);
  let undecidedTotal = ZERO;
  for (const asset of body.assets) {
    const residenceValue = residenceOf.get(asset.id) ?? ZERO;
    if (residence.personId) credit(residence.personId, residenceValue);
    const value = sub(frac(asset.value ?? 0), residenceValue);
    const item = dispositionOfAsset(body, asset.id) ?? whole;
    const problem = amountProblem(item, asset.value);
    if (problem && !blockers.includes(`${problem}ため`)) blockers.push(`${problem}ため`);
    const { recipients, undecided } = resolveRecipients(body, item, asset.value);
    recipients.forEach((share, personId) => credit(personId, mul(value, share)));
    undecidedTotal = add(undecidedTotal, mul(value, undecided));
  }

  for (const obligation of body.dispositions.flatMap((item) => item.obligations)) {
    if (obligation.kind === 'compensation' && obligation.amount === null) blockers.push('金額が空の代償金があるため');
    const amount = frac(obligation.amount ?? 0);
    if (obligation.payerId) credit(obligation.payerId, sub(ZERO, amount));
    if (obligation.kind === 'compensation' && obligation.payeeId) credit(obligation.payeeId, amount);
  }

  const assetTotal = frac(body.assets.reduce((total, asset) => total + (asset.value ?? 0), 0));
  const debtTotal = frac(body.debts.reduce((total, debt) => total + (debt.balance ?? 0), 0));
  const giftTotal = frac(body.gifts
    .filter((gift) => isGiftInBase(gift, gift.personId !== null && heirs.has(gift.personId), today))
    .reduce((total, gift) => total + (gift.amount ?? 0), 0));
  const base = sub(add(assetTotal, giftTotal), debtTotal);

  // 債務を引き継ぐ割合: 遺言の定め → 全財産を1人 → 割合 → 法定相続分
  const decided = body.provisions.debts.shares.filter((share) => share.n > 0);
  const wholeShares = activeShares(whole);
  const debtShares = new Map<string, Fraction>();
  const debtRule: DebtRule = decided.length > 0 ? 'will'
    : whole?.mode === 'all' && wholeShares.length > 0 ? 'all'
      : whole?.mode === 'ratio' && wholeShares.length > 0 ? 'ratio' : 'legal';
  if (debtRule === 'will') decided.forEach((share) => debtShares.set(share.personId, portionOf(share)));
  else if (debtRule === 'legal') heirs.forEach((heir) => debtShares.set(heir.personId, heir.share));
  else resolveRecipients(body, whole).recipients.forEach((share, personId) => debtShares.set(personId, share));

  const ids = [...heirs.keys(), ...body.persons.map((person) => person.id)
    .filter((personId) => !heirs.has(personId) && (compare(received.get(personId) ?? ZERO, ZERO) !== 0 || debtShares.has(personId)))];
  const rows = ids.map((personId): ReserveRow => {
    const heir = heirs.get(personId);
    const share = heir?.share ?? ZERO;
    const reserve = heir?.reserve ?? ZERO;
    const reserveAmount = compare(base, ZERO) > 0 ? mul(base, reserve) : ZERO;
    const mine = received.get(personId) ?? ZERO;
    const gifts = heir
      ? frac(body.gifts.filter((gift) => gift.personId === personId && gift.specialBenefit).reduce((total, gift) => total + (gift.amount ?? 0), 0))
      : ZERO;
    const undecided = mul(undecidedTotal, share);
    const debts = mul(debtTotal, debtShares.get(personId) ?? ZERO);
    return {
      personId, isHeir: heir !== undefined, share, reserve, reserveAmount, received: mine, gifts, undecided, debts,
      shortage: add(sub(sub(sub(reserveAmount, mine), gifts), undecided), debts),
    };
  });
  return { blockers: [...new Set(blockers)], assetTotal, giftTotal, debtTotal, base, debtRule, rows };
}

/** 遺留分を持ち、不足している人だけ。計算できないときは空 */
export const shortages = (result: ReserveResult): ReserveRow[] =>
  result.blockers.length > 0 ? [] : result.rows.filter((row) => row.isHeir && compare(row.reserve, ZERO) > 0 && compare(row.shortage, ZERO) > 0);
