import {
  Activity, Building2, ChartColumnStacked, Calculator, CircleUserRound, DatabaseBackup, FilePenLine, History, Repeat2, Scale, UsersRound, WalletCards,
  type LucideIcon,
} from "lucide-react";
import type { Section } from "@/lib/portfolio-view";

/** 顧客の画面の目印。サイドバーと顧客一覧の「⋯」で共通。別の画面に同じ絵を使わない（見分けの役に立たなくなる）。 */
export const SECTION_ICONS = {
  profile: CircleUserRound,
  family: UsersRound,
  positions: FilePenLine,
  "position-list": WalletCards,
  balance: Scale,
  tax: Calculator,
  "progressive-tax": ChartColumnStacked,
  "secondary-inheritance": Repeat2,
  "property-plan": Building2,
  history: History,
  activity: Activity,
  backup: DatabaseBackup,
} satisfies Record<Section, LucideIcon>;
