/**
 * 入力タブの見出しに添える状態（何人・何件・直すところがあるか）。
 * タブを開かなくても、印刷を止めている所と入れ忘れが分かるようにする。
 */
export type InputTab = 'settings' | 'principals' | 'matters' | 'agent';

export type TabTone = 'error' | 'warn' | 'ok';
export type TabStatus = { text: string; tone: TabTone; title: string };

export type TabStatusInput = {
  /** 生年月日の誤りのキー（deceased / principal-<id> / subAgent） */
  birthErrorKeys: string[];
  /** 委任者の欄の氏名（法人名） */
  principalNames: string[];
  /** 選ばれた委任事項の件数（その他の委任事項を含む） */
  matterCount: number;
  /** 使者証明書だけ（委任事項を刷らない） */
  isMessenger: boolean;
  /** 選ぶ職員の呼び方 */
  staffRole: '復代理人' | '使者';
  /** 復代理人・使者の欄があるか（委任状だけのときは無い） */
  hasStaff: boolean;
  hasSubAgent: boolean;
};

const errorsIn = (keys: string[], tab: 'principals' | 'agent') =>
  keys.filter((key) => (tab === 'agent' ? key === 'subAgent' : key === 'deceased' || key.startsWith('principal-'))).length;

export const tabStatuses = (input: TabStatusInput): Partial<Record<InputTab, TabStatus>> => {
  const result: Partial<Record<InputTab, TabStatus>> = {};

  const principalErrors = errorsIn(input.birthErrorKeys, 'principals');
  const named = input.principalNames.filter((name) => name.trim()).length;
  result.principals = principalErrors > 0
    ? { text: '誤り', tone: 'error', title: `生年月日の誤りが${principalErrors}か所あります` }
    : named === 0
      ? { text: '未入力', tone: 'warn', title: '委任者の氏名がまだありません（空欄のまま印刷もできます）' }
      : { text: `${named}人`, tone: 'ok', title: `委任者${named}人` };

  if (!input.isMessenger) {
    result.matters = input.matterCount === 0
      ? { text: '0件', tone: 'error', title: '委任事項を選ぶまで印刷できません' }
      : { text: `${input.matterCount}件`, tone: 'ok', title: `委任事項${input.matterCount}件を記載します` };
  }

  const who = input.staffRole;
  if (errorsIn(input.birthErrorKeys, 'agent') > 0) {
    result.agent = { text: '誤り', tone: 'error', title: `${who}の生年月日に誤りがあります` };
  } else if (input.hasStaff && !input.hasSubAgent) {
    result.agent = { text: '未選択', tone: 'warn', title: `${who}がまだ選ばれていません（空欄のまま印刷もできます）` };
  }
  return result;
};

/** 「次へ」で進む先。最後のタブには無い */
export const nextTab = (tabs: { id: InputTab; label: string }[], current: InputTab) => {
  const index = tabs.findIndex(({ id }) => id === current);
  return index >= 0 ? tabs[index + 1] : undefined;
};
