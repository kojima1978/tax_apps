// GET /cases/:id/dashboard の応答（server/services/dashboard.ts の getDashboard）。
// サーバーの関数から型を引くと Prisma の型まで画面側の型検査に入るので、形はここに書き写す。
// 集計の型（DB に依存しない lib/aggregate.ts）はそのまま使う

import type { AccountSummary, AiGroup, AiSuggestion, TransferEndpoint, UnclassifiedGroup } from '../../../server/lib/aggregate';
import type { HeirTransferSummary, TransferDirection } from '../../../server/lib/holder';
import type { InheritanceReview } from '../../../server/lib/inheritanceReview';

export const TABS = ['overview', 'all', 'unclassified', 'ai', 'transfers', 'cleanup', 'flagged'] as const;
export type Tab = (typeof TABS)[number];

export type Page<T> = { items: T[]; total: number; page: number; pageCount: number; perPage: number };

// 一覧の1行（services/dashboard.ts の row）
export type TxRow = {
  id: number;
  date: string | null;
  description: string;
  amountOut: number;
  amountIn: number;
  balance: number | null;
  category: string;
  memo: string;
  bankName: string;
  branchName: string;
  accountType: string;
  accountNumber: string;
  isFlagged: boolean;
  isTransfer: boolean;
  // 質問候補タブだけ: メモが空の取引に添える質問文の下書き（保存はされていない）
  draft?: string;
};

export type DeletionBackup = { id: number; startId: number; endId: number; transactionCount: number; dateFrom: string | null; dateTo: string | null; createdAt: string };

export type ClassificationChangeSummary = {
  changeGroup: string;
  count: number;
  oldCategory: string;
  newCategory: string;
  createdAt: string;
  description: string | null;
  source: string;
  operatorName: string;
};

export type FilterOptions = {
  banks: string[];
  branches: string[];
  accounts: string[];
  categories: string[];
  bankToAccounts: Record<string, string[]>;
};

type Common = {
  case: { id: number; name: string; referenceDate: string | null };
  activeTab: Tab;
  latestDeletionBackup: DeletionBackup | null;
};

export type OverviewData = {
  // 相続税の検討（基準日が無ければ null）
  inheritanceReview: InheritanceReview | null;
  accountSummary: AccountSummary[];
  chartCategories: { labels: string[]; counts: number[]; totals: number[] };
  chartMonthly: { months: string[]; monthKeys: string[]; out: number[]; in: number[]; inheritanceStartMonth: string };
  totalOut: number;
  totalIn: number;
  netFlow: number;
  incomingTxCount: number;
  outgoingTxCount: number;
  earliestTransactionDate: string | null;
  latestTransactionDate: string | null;
};

export type PatternItem = { category: string; keywords: string[] };

export type TabData = {
  overview: OverviewData;
  all: { allTxs: Page<TxRow> & { sums: { out: number; in: number } } };
  unclassified: {
    unclassifiedTxs: Page<TxRow>;
    unclassifiedGroups: Page<UnclassifiedGroup>;
    unclassifiedGroupCount: number;
    unclassifiedTxTotal: number;
    maxGroupCount: number;
    groupSuggestions: Record<string, { category: string; score: number }>;
    highConfidenceGroups: AiGroup[];
    highConfidenceTxCount: number;
  };
  ai: {
    aiSuggestions: AiSuggestion[];
    aiGroups: AiGroup[];
    highConfidenceGroups: AiGroup[];
    highConfidenceTxCount: number;
    fuzzyThreshold: number;
    suggestionCutoff: number;
    defaultCutoff: number;
    // 下限より下の候補の点数（高い順。新しい100件の中）
    hiddenScores: number[];
    bulkCounts: Record<string, number>;
    targetCount: number;
    globalPatterns: PatternItem[];
    casePatterns: PatternItem[];
  };
  transfers: {
    transferPairs: { source: TransferEndpoint; destination: TransferEndpoint; amountDiff: number; direction: TransferDirection }[];
    transferSummary: { totalAmount: number; pairCount: number; pendingCount: number; unclassifiedCount: number };
    // 相続人の口座が1つも無ければ null（向きの絞り込みも出さない）
    heirTransfers: HeirTransferSummary | null;
  };
  cleanup: { accounts: { id: number; label: string; count: number }[]; duplicateTxs: (TxRow & { accountId: number | null; dupGroupIdx: 0 | 1 })[] };
  flagged: { flaggedTxs: TxRow[] };
};

export type DashboardSummary = Common & {
  noData: false;
  totalTxCount: number;
  classifiedCount: number;
  classifiedPct: number;
  unclassifiedCount: number;
  flaggedCount: number;
  suggestionsCount: number;
  latestClassificationChange: ClassificationChangeSummary | null;
  options: FilterOptions;
};

export type Dashboard = (Common & { noData: true }) | (DashboardSummary & Partial<TabData[Tab]>);
