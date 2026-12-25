import type { LucideIcon } from 'lucide-react';
import {
  Activity, Briefcase, Building, Calculator, ChartPie,
  Car, Clock, CreditCard, DatabaseBackup, FileSpreadsheet, FileText, Gift, Package, Receipt, ScrollText, Shield, TrendingUp, Users,
} from 'lucide-react';

export const categories = ['必要書類', '計算・評価', '分析・管理', 'その他'] as const;
export type Category = (typeof categories)[number];

export interface Application {
  title: string;
  description: string;
  url: string;
  icon: LucideIcon;
  category: Category;
}

export const applications: Application[] = [
  { title: '必要書類管理', description: '所得税・贈与税・相続税・公正証書遺言などの必要書類を一元管理', url: '/inheritance-tax-docs/', icon: FileText, category: '必要書類' },
  { title: '委任状', description: '委任状・復代理委任状・使者証明書の作成と印刷', url: '/power-of-attorney/', icon: ScrollText, category: '必要書類' },
  { title: '遺言書作成補助', description: '遺言書の文案・財産目録・遺留分の確認', url: '/will-drafting/', icon: ScrollText, category: '必要書類' },
  { title: '相続税計算', description: '相続税の概算計算', url: '/inheritance-tax-app/', icon: Calculator, category: '計算・評価' },
  { title: '贈与税計算', description: '贈与税計算・早見表・不動産取得税', url: '/gift-tax-simulator/', icon: Gift, category: '計算・評価' },
  { title: '退職金税額計算', description: '退職金の所得税・住民税を計算', url: '/retirement-tax-calc/', icon: CreditCard, category: '計算・評価' },
  { title: '譲渡所得税計算', description: '不動産・株式等の譲渡にかかる税額を試算', url: '/capital-gains-calc/', icon: TrendingUp, category: '計算・評価' },
  { title: '減価償却ツール', description: '耐用年数・簿価・期間償却を計算', url: '/depreciation-calc/', icon: Clock, category: '計算・評価' },
  { title: '減価償却資産評価', description: '相続税の減価償却資産を一括評価', url: '/asset-valuation/', icon: Package, category: '計算・評価' },
  { title: '株式評価明細書', description: '取引相場のない株式の評価明細書', url: '/stock-valuation-form/', icon: FileSpreadsheet, category: '計算・評価' },
  { title: '医療法人株式評価', description: '医療法人の出資持分の評価額を試算', url: '/medical/', icon: Activity, category: '計算・評価' },
  { title: '相続税の申告書', description: '第1表〜第15表・付表など全24様式の作成・印刷', url: '/inheritance-tax-form/', icon: ScrollText, category: '計算・評価' },
  { title: '資産・負債管理（PB）', description: '個人・ファミリーのB/Sを時価・流動性別に管理', url: '/private-banking/', icon: ChartPie, category: '分析・管理' },
  { title: '保険管理', description: '保険証券の管理・分析', url: '/insurance/', icon: Shield, category: '分析・管理' },
  { title: '預貯金分析', description: '預金移動の分析ツール', url: '/bank-analyzer/', icon: Building, category: '分析・管理' },
  { title: '案件管理', description: '相続税案件の進捗管理', url: '/itcm/', icon: Briefcase, category: '分析・管理' },
  { title: '社員台帳', description: '社員・部署・事務所の情報（各アプリが参照）', url: '/staff-directory/', icon: Users, category: '分析・管理' },
  { title: '料金表', description: '報酬についてのご案内', url: '/fee-table/', icon: Receipt, category: 'その他' },
  { title: 'バックアップ設定', description: '全アプリの自動バックアップ・保存世代・外部コピー先を設定', url: '/backup-settings/', icon: DatabaseBackup, category: 'その他' },
  // 一時リンク: fleet-board は tax_apps 外の別プロジェクト（ポート 3035）。
  // ゲートウェイ（nginx/default.conf）が開いたホスト名のまま :3035 へ転送する。
  { title: '社用車管理（FleetFlow）', description: '社用車の駐車位置・予約・利用履歴を管理', url: '/fleet-board/', icon: Car, category: 'その他' },
];
