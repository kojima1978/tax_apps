import type { CaseTab, CheckItem } from './checks';
import type { CaseBody } from './schema';

/** 案件のタブ。並びが作業の順で、左のサイドバー（狭い画面は上のタブ）と下の「前へ・次へ」が同じものを使う。withClient はお客様に見せながら使う画面、group はサイドバーの見出し */
export const CASE_TABS: { tab: CaseTab; label: string; group: string; withClient?: boolean; isEmpty?: (body: CaseBody) => boolean }[] = [
  { tab: 'family', label: '① 家族関係', group: '聞き取り', isEmpty: (body) => body.persons.length === 0 },
  { tab: 'assets', label: '② 財産', group: '聞き取り', isEmpty: (body) => body.assets.length === 0 },
  { tab: 'proposal', label: '分け方のご提案', group: 'お客様との面談', withClient: true },
  { tab: 'worksheet', label: '相談シート', group: 'お客様との面談', withClient: true },
  { tab: 'allocation', label: '③ 分け方', group: '仕上げ', isEmpty: (body) => body.dispositions.length === 0 },
  { tab: 'check', label: '④ 確認', group: '仕上げ' },
  { tab: 'draft', label: '⑤ 文案と印刷', group: '仕上げ' },
];

export interface TabMark { text: string; attention: boolean }

/** タブに付ける印。入力のタブは「直す」の件数、確認のタブは全部の件数 */
export function tabMark(tab: CaseTab, body: CaseBody, checks: CheckItem[]): TabMark | null {
  if (CASE_TABS.find((entry) => entry.tab === tab)?.isEmpty?.(body)) return { text: '未入力', attention: false };
  const fixes = checks.filter((item) => item.level === 'fix' && (tab === 'check' || item.tab === tab)).length;
  if (tab === 'check') return checks.length > 0 ? { text: `${checks.length}件`, attention: fixes > 0 } : null;
  return fixes > 0 ? { text: `直す ${fixes}`, attention: true } : null;
}

export function neighborTabs(tab: CaseTab | undefined) {
  const at = CASE_TABS.findIndex((entry) => entry.tab === tab);
  return { previous: at > 0 ? CASE_TABS[at - 1] : undefined, next: at >= 0 ? CASE_TABS[at + 1] : undefined };
}
