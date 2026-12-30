import { CASE_SORT_KEYS } from '@/lib/case-sort';
import { z } from 'zod';
import { MAX_SUMMARY_LENGTH } from './constants';
import { normalizePostalCodeDigits } from '@/lib/postal-code-format';
import { isRealIsoDate } from '@/lib/japanese-era';
import { MAX_SCHEDULE_STEPS, MAX_SCHEDULE_WORK_TASKS, MAX_SCHEDULE_WORKS, scheduleWorksErrors } from '@/lib/schedule-plan';

/** 入力された郵便番号を 7 桁数字に正規化 + バリデート（空 OR 7 桁数字のみ許可） */
const postalCodeSchema = z
  .string()
  .optional()
  .default('')
  .transform(v => normalizePostalCodeDigits(v))
  .refine(v => v === '' || /^\d{7}$/.test(v), '郵便番号は7桁の数字で入力してください');

/**
 * `YYYY-MM-DD` の日付。形だけでなく**実在する日付か**も見る。
 *
 * 正規表現だけだと `2026-02-31` が通る ── 日付として読んだ瞬間に3月3日へ化ける値が
 * そのままDBに残り、どこにも警告が出ない。CSV取込・APIのどちらから来ても同じ門で止める。
 */
const isoDate = (label = '日付形式が正しくありません（YYYY-MM-DD）') =>
  z.string().refine(v => isRealIsoDate(v), label);

// Status Schema (internal - used by createCaseSchema/listQuerySchema)
const caseStatusSchema = z.enum(['見積前', '見積中', '見送り', '受託', '手続中', '最終確認', '申告済', '請求済', '入金済']);

/** Int の列に入る金額の上限（PostgreSQL の integer） */
export const MAX_INT_AMOUNT = 2_147_483_647;
/** 遺産総額・申告納税額（BIGINT の列）の上限。桁の打ち間違いを止める */
export const MAX_ESTATE_AMOUNT = 999_999_999_999;

/** 円の金額。上限を超えた値は DB まで行かせず、どの欄かを添えて止める */
const yenAmount = (label: string, max = MAX_INT_AMOUNT) =>
  z.number().int(`${label}は整数で入力してください`)
    .min(0, `${label}は0以上を入力してください`)
    .max(max, `${label}は${max.toLocaleString('ja-JP')}円以下で入力してください`);

// Heir Schema (supports both personId reference and inline import format)
const heirByIdSchema = z.object({
  personId: z.number().int(),
  relationship: z.string().max(20, '続柄は20文字以内で入力してください').optional(),
  memo: z.string().optional(),
});
const heirImportSchema = z.object({
  name: z.string(),
  nameKana: z.string().optional(),
  phone: z.string().optional(),
  postalCode: postalCodeSchema,
  address: z.string().optional(),
  addressFromPostalCode: z.string().optional(),
  addressManual: z.string().optional(),
  dateOfBirth: isoDate('生年月日はYYYY-MM-DD形式の実在する日付で入力してください').optional(),
  relationship: z.string().max(20).optional(),
  memo: z.string().optional(),
});
const heirSchema = z.union([heirByIdSchema, heirImportSchema]);

// Related party Schema
const relatedPartySchema = z.object({
  personId: z.number().int(),
  memo: z.string().optional(),
});

// Progress Step Schema (internal - used by createCaseSchema)
const progressStepSchema = z.object({
  id: z.string(),
  name: z.string(),
  date: z.string().nullable(),
  memo: z.string().optional(),
  isDynamic: z.boolean().optional(),
});

// Expense Schema (internal - used by createCaseSchema)
const expenseSchema = z.object({
  date: isoDate(),
  description: z.string().min(1, '内容は必須です').max(200, '内容は200文字以内で入力してください'),
  amount: yenAmount('立替金の金額'),
  memo: z.string().max(500, '備考は500文字以内で入力してください').nullable().optional(),
  payerCompany: z.string().max(100, '立替えた法人の名前は100文字以内で入力してください').nullable().optional(),
});

const specialAdditionSchema = z.object({
  description: z.string().min(1, '特別業務報酬額の内容は必須です').max(100, '特別業務報酬額の内容は100文字以内で入力してください'),
  amount: yenAmount('特別業務報酬額'),
});

// 遺産整理業務の明細（internal - createCaseSchema で使う）
const caseAdministrativeFeeSchema = z.object({
  feeItemId: z.number().int().nullable().optional(),
  category: z.string().max(40, '手続き分類は40文字以内で入力してください').optional().default(''),
  name: z.string().min(1, '手続き内容は必須です').max(120, '手続き内容は120文字以内で入力してください'),
  quantity: z.number().int().min(0, '件数は0以上を入力してください').max(999, '件数は999以下を入力してください'),
  unitPrice: yenAmount('単価'),
  memo: z.string().max(200, '備考は200文字以内で入力してください').nullable().optional(),
});

// Case Schemas
export const createCaseSchema = z.object({
  deceasedName: z.string().min(1, '被相続人氏名は必須です').max(100, '被相続人氏名は100文字以内で入力してください'),
  deceasedNameKana: z.string().max(100, '被相続人フリガナは100文字以内で入力してください').optional().default(''),
  dateOfDeath: isoDate(),
  fiscalYear: z.number().int('年度は整数で入力してください').min(2000, '年度は2000年以上を入力してください').max(2100, '年度は2100年以下を入力してください'),
  status: caseStatusSchema.optional().default('見積前'),
  isUndivided: z.boolean().optional().default(false),
  taxAmount: yenAmount('申告納税額', MAX_ESTATE_AMOUNT).optional().default(0),
  assigneeId: z.number().int().nullable().optional(),
  internalReferrerId: z.number().int().nullable().optional(),
  feeAmount: yenAmount('報酬').optional().default(0),
  referrerId: z.number().int().nullable().optional(),
  estimateAmount: yenAmount('見積額').optional().default(0),
  propertyValue: yenAmount('遺産総額', MAX_ESTATE_AMOUNT).optional().default(0),
  referralFeeRate: z.number().min(0, '紹介料率は0%以上を入力してください').max(100, '紹介料率は100%以下を入力してください').nullable().optional(),
  referralFeeAmount: yenAmount('紹介料').optional(),
  estimateReferralFeeAmount: yenAmount('見積紹介料').optional(),
  isReferralFeeManual: z.boolean().optional(),
  isEstimateReferralFeeManual: z.boolean().optional(),
  landRosenkaCount: z.number().int().min(0, '土地数（路線価）は0以上を入力してください').optional().default(0),
  landBairitsuCount: z.number().int().min(0, '土地数（倍率）は0以上を入力してください').optional().default(0),
  unlistedStockCount: z.number().int().min(0, '非上場株式数は0以上を入力してください').optional().default(0),
  feeCalculationHeirCount: z.number().int().min(0, '報酬計算上の相続人数は0以上を入力してください').optional().default(0),
  discountAmount: yenAmount('値引額').optional().default(0),
  administrativeDiscountEnabled: z.boolean().optional(),
  administrativeDiscountAmount: yenAmount('遺産整理業務分の値引額').nullable().optional(),
  feeCalcSnapshot: z.record(z.any()).nullable().optional(),
  summary: z.string().max(MAX_SUMMARY_LENGTH, `特記事項は${MAX_SUMMARY_LENGTH}文字以内で入力してください`).nullable().optional(),
  memo: z.string().nullable().optional(),
  caseAddedDate: isoDate().nullable().optional(),
  caseCompletedDate: isoDate().nullable().optional(),
  billedDate: isoDate().nullable().optional(),
  paidDate: isoDate().nullable().optional(),
  heirs: z.array(heirSchema).max(10, '相続人は最大10件までです').optional(),
  relatedParties: z.array(relatedPartySchema).max(20, '関係者は最大20件までです').optional(),
  progress: z.array(progressStepSchema)
    .refine(steps => new Set(steps.map(step => step.id)).size === steps.length, '同じ工程が重なっています')
    .optional(),
  expenses: z.array(expenseSchema).optional(),
  specialAdditions: z.array(specialAdditionSchema).max(2, '特別業務報酬額は最大2行までです').optional(),
  administrativeFees: z.array(caseAdministrativeFeeSchema).max(100, '遺産整理業務の明細は最大100行までです').optional(),
});

export const updateCaseSchema = createCaseSchema.partial().extend({
  updatedAt: z.string().optional(), // 楽観ロック用（ISO 8601）
});

export const caseIdParamSchema = z.object({
  id: z.coerce.number().int('無効なID形式です'),
});

// 工程表。書きかけでも残せるよう、内容や時期の未入力（空文字）は通す（印刷は画面が止める）
const scheduleMonth = z.string().refine(v => v === '' || isRealIsoDate(`${v}-01`), '月の形式が正しくありません（YYYY-MM）');
const scheduleText = z.string().max(40, '工程表の文字は40文字以内で入力してください');
const scheduleTaskList = z.array(z.string().min(1).max(100)).max(20);
const scheduleStepSchema = z.object({
  id: z.string().min(1).max(100),
  workId: z.string().max(100),
  title: scheduleText,
  client: scheduleTaskList,
  office: scheduleTaskList,
  clientOther: scheduleText,
  officeOther: scheduleText,
  timing: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('auto') }),
    z.object({ mode: z.literal('month'), value: scheduleMonth }),
    // 以前の保存に残る形
    z.object({ mode: z.literal('date'), value: z.literal('').or(isoDate()) }),
  ]),
  decidedDate: isoDate().optional(),
});

export const saveCaseScheduleSchema = z.object({
  addressee: z.string().max(100, '宛先は100文字以内で入力してください'),
  startMonth: scheduleMonth,
  currentStepId: z.string(),
  steps: z.array(scheduleStepSchema).min(1).max(MAX_SCHEDULE_STEPS),
  /** 開いたときの版。まだ保存していなければ null */
  updatedAt: z.string().nullable(),
})
  .refine(v => new Set(v.steps.map(step => step.id)).size === v.steps.length, '回の番号が重複しています')
  .refine(v => v.steps.some(step => step.id === v.currentStepId), '「今回」に当たる回がありません');

export type SaveCaseScheduleInput = z.infer<typeof saveCaseScheduleSchema>;

// 会社の標準工程（設定）。名前の空欄・重複と標準の回数は、画面と同じ scheduleWorksErrors で見る
const scheduleWorkTasks = z.array(z.object({ name: scheduleText.trim(), standard: z.boolean() })).max(MAX_SCHEDULE_WORK_TASKS);
export const saveScheduleStandardSchema = z.object({
  works: z.array(z.object({
    id: z.string().min(1).max(100),
    title: scheduleText.trim(),
    isStandard: z.boolean(),
    client: scheduleWorkTasks,
    office: scheduleWorkTasks,
  })).min(1).max(MAX_SCHEDULE_WORKS)
    .refine(works => new Set(works.map(work => work.id)).size === works.length, '内容の番号が重複しています')
    .superRefine((works, ctx) => scheduleWorksErrors(works).forEach(message => ctx.addIssue({ code: z.ZodIssueCode.custom, message }))),
  /** 開いたときの版。まだ保存していなければ null */
  updatedAt: z.string().nullable(),
});

export type SaveScheduleStandardInput = z.infer<typeof saveScheduleStandardSchema>;

// Assignee Schemas
export const createAssigneeSchema = z.object({
  name: z.string().min(1, '氏名は必須です').max(50, '氏名は50文字以内で入力してください'),
  employeeId: z.string().max(20, '社員番号は20文字以内で入力してください').optional(),
  departmentId: z.number().int().nullable().optional(),
});

export const updateAssigneeSchema = createAssigneeSchema.partial().extend({
  active: z.boolean().optional(),
});

// Department Schemas
export const createDepartmentSchema = z.object({
  name: z.string().min(1, '部署名は必須です').max(50, '部署名は50文字以内で入力してください'),
  sortOrder: z.number().int().min(0).optional().default(0),
});

export const updateDepartmentSchema = createDepartmentSchema.partial().extend({
  active: z.boolean().optional(),
});

// Company Schemas
export const createCompanySchema = z.object({
  name: z.string().min(1, '会社名は必須です').max(100, '会社名は100文字以内で入力してください'),
});

export const updateCompanySchema = createCompanySchema.partial().extend({
  active: z.boolean().optional(),
});

// CompanyBranch Schemas
export const createCompanyBranchSchema = z.object({
  companyId: z.number().int('会社IDは整数で入力してください'),
  name: z.string().min(1, '部門名は必須です').max(50, '部門名は50文字以内で入力してください'),
});

export const updateCompanyBranchSchema = createCompanyBranchSchema.partial().extend({
  active: z.boolean().optional(),
});

// Referrer Schemas
export const createReferrerSchema = z.object({
  companyId: z.number().int('会社IDは整数で入力してください'),
  branchId: z.number().int().nullable().optional(),
});

export const updateReferrerSchema = createReferrerSchema.partial().extend({
  active: z.boolean().optional(),
});

// AdministrativeFeeItem Schemas（遺産整理業務の料金表）
export const createAdministrativeFeeItemSchema = z.object({
  category: z.string().min(1, '手続き分類は必須です').max(40, '手続き分類は40文字以内で入力してください'),
  name: z.string().min(1, '手続き内容は必須です').max(120, '手続き内容は120文字以内で入力してください'),
  unitPrice: z.number().int().min(0, '料金は0以上を入力してください').max(99999999, '料金が大きすぎます'),
  note: z.string().max(200, '備考は200文字以内で入力してください').nullable().optional(),
  sortOrder: z.number().int().min(0).optional().default(0),
  categoryOrder: z.number().int().min(0).optional(),
});

export const updateAdministrativeFeeItemSchema = createAdministrativeFeeItemSchema.partial().extend({
  active: z.boolean().optional(),
});

/** Excel・貼り付けからの取込。分類＋手続き内容が同じ行は単価を上書きし、無い行は追加する */
export const importAdministrativeFeeItemsSchema = z.object({
  items: z.array(createAdministrativeFeeItemSchema.omit({ sortOrder: true, categoryOrder: true }))
    .min(1, '取り込む行がありません')
    .max(300, '一度に取り込めるのは300行までです'),
}).strict();

// Person Schemas（HeirPerson / RelatedPartyPerson 共通の項目構造）
const personBaseSchema = z.object({
  name: z.string().min(1, '氏名は必須です').max(100, '氏名は100文字以内で入力してください'),
  nameKana: z.string().max(100, 'フリガナは100文字以内で入力してください').optional().default(''),
  phone: z.string().max(30).optional().default(''),
  postalCode: postalCodeSchema,
  address: z.string().max(200).optional().default(''),
  addressFromPostalCode: z.string().max(200).optional().default(''),
  addressManual: z.string().max(200).optional().default(''),
  memo: z.string().max(500).optional().default(''),
});

export const createHeirPersonSchema = personBaseSchema.extend({
  dateOfBirth: z
    .string()
    .optional()
    .nullable()
    .transform(v => (v && v.trim() !== '' ? v : null))
    .refine(v => v === null || isRealIsoDate(v), '生年月日はYYYY-MM-DD形式の実在する日付で入力してください'),
});
export const updateHeirPersonSchema = createHeirPersonSchema.partial().extend({
  active: z.boolean().optional(),
});

export const createRelatedPartyPersonSchema = personBaseSchema.extend({
  profession: z.string().max(50, '業種は50文字以内で入力してください').optional().default(''),
});
export const updateRelatedPartyPersonSchema = createRelatedPartyPersonSchema.partial().extend({
  active: z.boolean().optional(),
});

// Sort Field Schema (internal - used by listQuerySchema)
const sortFieldSchema = z.enum(CASE_SORT_KEYS);

const sortOrderSchema = z.enum(['asc', 'desc']);
const dateQuerySchema = isoDate().optional();

// Query Params Schema
export const listQuerySchema = z.object({
  view: z.enum(['list']).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(200).optional().default(100),
  status: z.string().optional(),
  isUndivided: z.coerce.boolean().optional(),
  hideClosed: z.coerce.boolean().optional(),
  fiscalYear: z.coerce.number().int().optional(),
  fiscalYears: z.string().regex(/^\d{4}(,\d{4})*$/).optional(),
  search: z.string().optional(),
  assigneeId: z.coerce.number().int().optional(),
  internalReferrerId: z.coerce.number().int().optional(),
  staffId: z.coerce.number().int().optional(),
  referrerCompany: z.string().optional(),
  unassigned: z.coerce.boolean().optional(),
  noReferrer: z.coerce.boolean().optional(),
  deadlineSoon: z.coerce.boolean().optional(),
  deadlineOverdue: z.coerce.boolean().optional(),
  attention: z.enum(['unbilled', 'unpaid', 'unassigned', 'planMissing', 'planOverdue', 'deadline30', 'feeMissing']).optional(),
  department: z.string().optional(),
  caseAddedFrom: dateQuerySchema,
  caseAddedTo: dateQuerySchema,
  caseCompletedFrom: dateQuerySchema,
  caseCompletedTo: dateQuerySchema,
  billedFrom: dateQuerySchema,
  billedTo: dateQuerySchema,
  paidFrom: dateQuerySchema,
  paidTo: dateQuerySchema,
  // 指定が無ければ標準の並び（年度の新しい順 → 期限の早い順）
  sortBy: sortFieldSchema.optional(),
  sortOrder: sortOrderSchema.optional().default('asc'),
});

export const selectedCaseIdsSchema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(200) }).strict();

// Type exports
export type CreateCaseInput = z.infer<typeof createCaseSchema>;
export type UpdateCaseInput = z.infer<typeof updateCaseSchema>;
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;
export type CreateAssigneeInput = z.infer<typeof createAssigneeSchema>;
export type UpdateAssigneeInput = z.infer<typeof updateAssigneeSchema>;
export type CreateCompanyInput = z.infer<typeof createCompanySchema>;
export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;
export type CreateCompanyBranchInput = z.infer<typeof createCompanyBranchSchema>;
export type UpdateCompanyBranchInput = z.infer<typeof updateCompanyBranchSchema>;
export type CreateAdministrativeFeeItemInput = z.infer<typeof createAdministrativeFeeItemSchema>;
export type UpdateAdministrativeFeeItemInput = z.infer<typeof updateAdministrativeFeeItemSchema>;
export type ImportAdministrativeFeeItemsInput = z.infer<typeof importAdministrativeFeeItemsSchema>;
export type CreateReferrerInput = z.infer<typeof createReferrerSchema>;
export type UpdateReferrerInput = z.infer<typeof updateReferrerSchema>;
export type CreateHeirPersonInput = z.infer<typeof createHeirPersonSchema>;
export type UpdateHeirPersonInput = z.infer<typeof updateHeirPersonSchema>;
export type CreateRelatedPartyPersonInput = z.infer<typeof createRelatedPartyPersonSchema>;
export type UpdateRelatedPartyPersonInput = z.infer<typeof updateRelatedPartyPersonSchema>;
export type ListQueryInput = z.infer<typeof listQuerySchema>;
