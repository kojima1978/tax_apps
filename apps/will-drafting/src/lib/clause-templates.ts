/** 定型文（SPEC 7.4）。文面は DB で版を重ねる。ここは初版の種と、使えるトークンの定義。 */

export interface ClauseDef {
  id: string;
  condition: string;
  text: string;
  bookPage: string;
}

export const CLAUSE_DEFS = [
  { id: 'preamble', condition: '必ず', text: '遺言者{遺言者}は、次のとおり遺言する。', bookPage: '' },
  { id: 'revoke-all', condition: '前の遺言がある', text: '遺言者は、この遺言より前にした遺言をすべて撤回する。', bookPage: '544〜' },
  { id: 'revoke-one', condition: '前の遺言を1つだけ撤回', text: '遺言者は、{作成日}付け{公証役場名}作成第{証書番号}号の公正証書遺言を撤回する。', bookPage: '544〜' },
  { id: 'give-heir', condition: '推定相続人・1人', text: '遺言者は、{続柄}{氏名}（{生年月日}生）に、次の財産を相続させる。', bookPage: '68〜' },
  { id: 'give-other', condition: '相続人以外・1人', text: '遺言者は、{氏名}（{生年月日}生、住所 {住所}）に、次の財産を遺贈する。', bookPage: '264〜' },
  { id: 'give-corp', condition: '法人', text: '遺言者は、{名称}（主たる事務所 {所在地}）に、次の財産を遺贈する。', bookPage: '264〜' },
  { id: 'give-shared', condition: '数人', text: '遺言者は、次の財産を、{受取人へ}{渡す言葉}。', bookPage: '79' },
  { id: 'give-amount', condition: '預貯金を金額で分ける', text: '遺言者は、次の預貯金のうち、{受取人と金額}を{渡す言葉}。', bookPage: '' },
  { id: 'give-amount-rest', condition: '預貯金を金額で分けた残り', text: '遺言者は、次の預貯金から前記の金額を差し引いた残額を、{受取人へ}{渡す言葉}。', bookPage: '' },
  { id: 'spouse-residence', condition: '配偶者居住権・終身', text: '遺言者は、{続柄}{氏名}に、次の建物の配偶者居住権を遺贈する。存続期間は、{氏名}の終身の間とする。', bookPage: '' },
  { id: 'spouse-residence-years', condition: '配偶者居住権・年数', text: '遺言者は、{続柄}{氏名}に、次の建物の配偶者居住権を遺贈する。存続期間は、遺言者の死亡の日から{年数}年間とする。', bookPage: '' },
  { id: 'liquidate', condition: '売って分ける', text: '遺言者は、遺言執行者に次の財産を売却させ、その代金から売却の費用を差し引いた残額を、{受取人へ}{渡す言葉}。', bookPage: '176、198' },
  { id: 'residue', condition: '残り全部', text: '遺言者は、前条までに定めた財産を除くその他一切の財産を、{受取人へ}{渡す言葉}。', bookPage: '169〜' },
  { id: 'all', condition: '全財産', text: '遺言者は、その有する一切の財産を、{受取人へ}{渡す言葉}。', bookPage: '169、374' },
  { id: 'ratio', condition: '割合', text: '遺言者は、その有する一切の財産を、{受取人へ}{渡す言葉}。', bookPage: '184〜189' },
  { id: 'compensation', condition: '代償金', text: '{払う人}は、第{条}条の財産を取得する負担として、{相手}に対し、金{金額}円を遺言者の死亡の日から{期間}以内に支払う。', bookPage: '197' },
  { id: 'burden', condition: '負担', text: '{払う人}は、第{条}条の財産を取得する負担として、{負担の内容}。', bookPage: '395〜406' },
  { id: 'fallback', condition: '予備の受取人', text: '遺言者の死亡以前に{氏名}が死亡していたときは、第{条}条により{氏名}に{元の渡す言葉}とした財産を、{受取人へ}{渡す言葉}。', bookPage: '499〜521' },
  { id: 'fallback-children', condition: '予備の受取人・その人の子に等分', text: '遺言者の死亡以前に{氏名}が死亡していたときは、第{条}条により{氏名}に{元の渡す言葉}とした財産を、遺言者の死亡の時に生存する{氏名}の子に、均等の割合で{渡す言葉}。', bookPage: '499〜521' },
  { id: 'debts', condition: '債務の負担', text: '遺言者の債務並びに葬儀及び埋葬の費用は、{負担する人が}負担する。', bookPage: '' },
  { id: 'rites', condition: '祭祀', text: '遺言者は、祖先の祭祀を主宰すべき者として、{続柄}{氏名}を指定する。', bookPage: '561〜566' },
  { id: 'executor', condition: '遺言執行者', text: '遺言者は、この遺言の遺言執行者として、{執行者}を指定する。', bookPage: '452〜463' },
  { id: 'executor-next', condition: '予備の執行者', text: '{氏名}が遺言者の死亡以前に死亡し、又は就任しないときは、{執行者}を遺言執行者に指定する。', bookPage: '452〜463' },
  { id: 'executor-power', condition: '執行者の権限', text: '遺言執行者は、不動産の登記手続、預貯金の解約及び払戻し、有価証券の名義変更その他この遺言を執行するために必要な一切の行為を、単独ですることができる。', bookPage: '469〜480' },
  { id: 'executor-fee', condition: '執行者の報酬', text: '遺言執行者の報酬は、{報酬}とする。', bookPage: '481〜' },
] as const satisfies readonly ClauseDef[];

export type ClauseId = (typeof CLAUSE_DEFS)[number]['id'];
export const CLAUSE_IDS = CLAUSE_DEFS.map((def) => def.id) as ClauseId[];

export interface ClauseTemplate extends ClauseDef {
  version: number;
  confirmedBy: string;
  confirmedTitle: string;
  confirmedOn: string;
  createdAt: string;
}

export const seedTemplates = (createdAt = ''): ClauseTemplate[] =>
  CLAUSE_DEFS.map((def) => ({ ...def, version: 1, confirmedBy: '', confirmedTitle: '', confirmedOn: '', createdAt }));

export const isConfirmed = (template: Pick<ClauseTemplate, 'confirmedBy' | 'confirmedTitle' | 'confirmedOn'>): boolean =>
  template.confirmedBy !== '' && template.confirmedTitle !== '' && template.confirmedOn !== '';

const TOKEN = /\{([^{}]*)\}/g;
export const tokensIn = (text: string): string[] => [...new Set([...text.matchAll(TOKEN)].map((match) => match[1]))];
export const allowedTokens = (id: ClauseId): string[] => tokensIn(CLAUSE_DEFS.find((def) => def.id === id)!.text);

/** 直した定型文の検査。使えない { } があると文案に残ってしまうので、保存の前に止める */
export function templateProblem(id: ClauseId, text: string): string | null {
  if (text.trim() === '') return '文面が空です';
  const allowed = allowedTokens(id);
  const unknown = tokensIn(text).filter((token) => !allowed.includes(token));
  if (unknown.length > 0) return `使えない差し込みがあります: ${unknown.map((token) => `{${token}}`).join('、')}`;
  if (/[{}]/.test(text.replace(TOKEN, ''))) return '{ } の組が合っていません';
  const missing = allowed.filter((token) => !tokensIn(text).includes(token));
  if (missing.length > 0) return `差し込みが抜けています: ${missing.map((token) => `{${token}}`).join('、')}`;
  return null;
}

export const fillTemplate = (text: string, values: Record<string, string>): string =>
  text.replace(TOKEN, (_match, token: string) => values[token] ?? `［${token} 未入力］`);
