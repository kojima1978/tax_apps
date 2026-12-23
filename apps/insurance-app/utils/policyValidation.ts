import { DISPLAY_POLICY_TYPES, isIncomeProtectionPolicyType } from '@/types';
import type { Agency, FamilyMember, Policy, ValuationSettings } from '@/types';
import { getBeneficiaryAllocations } from '@/utils/beneficiaryUtils';

const VALID_FREQUENCIES: readonly string[] = ['monthly', 'annual', 'single'];
const DEATH_BENEFIT_TYPES: readonly string[] = ['終身保険', '定期保険', '収入保障保険', '変額終身保険', '養老保険'];
const MEDICAL_BENEFIT_TYPES: readonly string[] = ['医療保険', 'がん保険'];
const FINITE_END_AGE_TYPES: readonly string[] = ['定期保険', '収入保障保険', '養老保険'];
const CONTRACT_DATE_OPTIONAL_TYPES: readonly string[] = ['個人年金保険', '終身保険', '変額終身保険'];

export interface SaveIssue {
  message: string;
  /** 直す場所が証券のときだけ入る。画面はこれを使ってその証券の編集を開く。 */
  policyId?: string;
}

/** 証券を名指しする名前。確認文とエラーの両方で使う。例: `A生命 終身保険（証券番号 123）` */
export function describePolicy(policy: Pick<Policy, 'companyName' | 'policyType' | 'policyNumber'>): string {
  const name = [policy.companyName || '会社名未入力', policy.policyType].filter(Boolean).join(' ');
  return policy.policyNumber ? `${name}（証券番号 ${policy.policyNumber}）` : name;
}

function findPolicyProblem(policy: Policy, familyMemberIds: Set<string>): string | null {
  if (!policy.companyName) return '保険会社が未入力です';
  if (!(DISPLAY_POLICY_TYPES as readonly string[]).includes(policy.policyType)) return `保険種類「${policy.policyType}」が不正です`;
  if (!CONTRACT_DATE_OPTIONAL_TYPES.includes(policy.policyType) && !policy.contractDate) return '契約日が未入力です';
  if (!policy.insuredId) return '被保険者が未設定です';
  if (!familyMemberIds.has(policy.insuredId)) return '被保険者が家族情報に存在しません';
  if (!VALID_FREQUENCIES.includes(policy.paymentFrequency)) return `払方「${policy.paymentFrequency}」が不正です`;

  if (policy.policyType === '個人年金保険') {
    if (!policy.paymentEndAge || policy.paymentEndAge === 999) return '年金受取開始年齢が必要です';
    if (!policy.pensionRecipientId) return '年金受取人が必要です';
    if (
      policy.pensionStartMode === 'fiscalYear'
      && (!policy.pensionStartFiscalYear || policy.pensionStartFiscalYear < 1900 || policy.pensionStartFiscalYear > 2200)
    ) return '年金受取開始年度が必要です';
    if (!policy.pensionPayoutYears || policy.pensionPayoutYears <= 0 || policy.pensionPayoutYears > 100) {
      return '1〜100年の年金受取年数が必要です';
    }
    if (!policy.maturityBenefit || policy.maturityBenefit <= 0) return '年金原資（受取総額）が必要です';
    return null;
  }

  if (DEATH_BENEFIT_TYPES.includes(policy.policyType)) {
    const allocations = getBeneficiaryAllocations(policy);
    if (allocations.length === 0) return '保険金受取人が必要です';
    if (allocations.some(allocation => !familyMemberIds.has(allocation.beneficiaryId))) {
      return '保険金受取人が家族情報に存在しません';
    }
    if (Math.abs(allocations.reduce((sum, allocation) => sum + allocation.percentage, 0) - 100) > 0.001) {
      return '受取割合の合計を100%にしてください';
    }
    if (!policy.deathBenefitDisease || policy.deathBenefitDisease <= 0) {
      return `${isIncomeProtectionPolicyType(policy.policyType) ? '死亡保険金月額' : '死亡保障額'}が必要です`;
    }
  }
  if (
    MEDICAL_BENEFIT_TYPES.includes(policy.policyType)
    && (policy.hospDayDisease || 0) <= 0
    && (policy.diagnosisBenefit || 0) <= 0
  ) return '入院日額または診断一時金が必要です';
  if (policy.policyType === '養老保険' && (!policy.maturityBenefit || policy.maturityBenefit <= 0)) return '満期保険金が必要です';
  if (FINITE_END_AGE_TYPES.includes(policy.policyType) && policy.policyEndAge === 999) return '保険期間の終了年齢が必要です';
  return null;
}

/** 保存前の確認。直す所を全部返す（証券は1件につき最初の1つ）。 */
export function findSaveIssues(
  familyMembers: FamilyMember[],
  policies: Policy[],
  agency: Agency,
  valuationSettings: ValuationSettings,
): SaveIssue[] {
  const issues: SaveIssue[] = [];
  if (familyMembers.length === 0) issues.push({ message: '家族情報が1件もありません' });
  if (familyMembers.some(member => !member.id)) issues.push({ message: '家族情報にIDが不足しています' });
  if (familyMembers.some(member => !member.relationship)) issues.push({ message: '続柄が未入力の家族がいます' });
  if (familyMembers.some(member => !['male', 'female'].includes(member.gender))) issues.push({ message: '性別が不正な家族がいます' });
  if ([agency.name, agency.representative, agency.phone].some(value => typeof value !== 'string')) {
    issues.push({ message: '代理店情報が不正です' });
  }
  if (policies.some(policy => policy.currency === 'USD') && valuationSettings.usdJpyRate <= 0) {
    issues.push({ message: 'ドル建て商品があるため、基本情報に現在評価用USD/JPYレートを入力してください' });
  }

  const familyMemberIds = new Set(familyMembers.map(member => member.id));
  policies.forEach(policy => {
    const problem = findPolicyProblem(policy, familyMemberIds);
    if (problem) issues.push({ message: `${describePolicy(policy)}：${problem}`, policyId: policy.id });
  });
  return issues;
}
