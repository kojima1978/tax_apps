import { ASSET_TYPES, assetTitle, filledGroups, groupNote, missingFields } from './asset-types';
import type { CheckItem } from './checks';
import { toWareki } from './dates';
import { requiredDocuments } from './documents';
import { yenText } from './format';
import type { HeirResult } from './heirs';
import type { CaseBody } from './schema';

/**
 * お客様と書類を見ながら確かめる「ご確認いただきたいこと」（SPEC 2.6）。
 * 印刷と Word が同じ中身を使う。事務所の中で直すこと（割合の合計、文案の言葉、判断能力など）は載せない。
 */

export const CHECK_SHEET_TITLE = 'ご確認いただきたいこと';
export const CHECK_SHEET_GUIDE = '書類と見比べて、合っていれば□に印を付けてください。違うところは線を引いて書き直し、空いているところは書き足してください。';

export interface CheckSheet {
  family: { key: string; relation: string; name: string; born: string; address: string }[];
  assets: { key: string; label: string; rows: { key: string; what: string; value: string; missing: string }[] }[];
  debts: { key: string; what: string; value: string }[];
  /** この方の入力から出る、決めていただくこと */
  decisions: { key: string; question: string; answers: string[] }[];
  /** どの方にもお聞きすること */
  questions: { key: string; question: string; answers: string[] }[];
  documents: string[];
}

const BLANK = '（　　　　　　　　　　　　）';
const AGREE = ['□ このままでよい', `□ 考え直す${BLANK}`];
const YES_NO = ['□ ない', `□ ある${BLANK}`];
const QUESTIONS: CheckSheet['questions'] = [
  { key: 'will', question: '前に書いた遺言書はありますか。', answers: YES_NO },
  { key: 'family', question: '上の表のほかに、お子さま（前の結婚でのお子さま、認知した方、養子の方）はいらっしゃいますか。', answers: YES_NO },
  { key: 'asset', question: '上の表のほかに、財産はありますか。（ほかの銀行の口座、共有の土地、貸しているお金、貴金属など）', answers: YES_NO },
  { key: 'debt', question: '借入金や、だれかの保証人になっているものはありますか。', answers: YES_NO },
  { key: 'gift', question: 'これまでに、ご家族などへまとまったお金や不動産を渡したことはありますか。', answers: YES_NO },
  { key: 'insurance', question: '生命保険に入っていますか。受取人はどなたですか。', answers: ['□ 入っていない', '□ 入っている', '受取人（　　　　　　　　）'] },
];

const line = (texts: string[]) => texts.filter(Boolean).join('\n');

export function checkSheet(body: CaseBody, heirs: HeirResult, checks: CheckItem[]): CheckSheet {
  const ids = checks.map((item) => item.id);
  const has = (id: string) => ids.includes(id);
  const some = (pattern: RegExp) => ids.some((id) => pattern.test(id));
  const names = body.persons.filter((person) => !person.deceased).map((person) => `□ ${person.name || '（お名前　　　　　　）'}`);
  const { testator } = body;
  const decisions: (CheckSheet['decisions'][number] | false)[] = [
    ...body.assets.map((asset) => has(`nobody-${asset.id}`) && { key: `nobody-${asset.id}`, question: `「${assetTitle(asset)}」を、どなたに渡しますか。`, answers: names }),
    (has('no-residue') || has('whole-empty')) && { key: 'residue', question: '後から見つかった財産は、どなたに渡しますか。', answers: names },
    some(/^(fallback-|dead-)/) && { key: 'fallback', question: '受け取る方が先に亡くなっていたとき、代わりにどなたに渡しますか。', answers: ['□ その方のお子さまへ', `□ ほかの方へ${BLANK}`, '□ 決めない'] },
    some(/^obligation/) && { key: 'obligation', question: '代わりに払ってもらうお金や、お願いごとは、だれが・だれに・いくら（何を）ですか。', answers: ['\n'] },
    ...body.assets.map((asset) => has(`co-own-${asset.id}`) && { key: `co-own-${asset.id}`, question: `「${assetTitle(asset)}」を、2人以上で持つことになります。売るときには、全員の同意が要ります。`, answers: AGREE }),
    ...body.persons.map((person) => has(`reserve-${person.id}`) && { key: `reserve-${person.id}`, question: `${person.name || '氏名未入力'}さんの受け取る額が、法律で守られた最低限の取り分（遺留分）より少なくなる見込みです。後で、お金を求められることがあります。`, answers: AGREE }),
    ...body.persons.map((person) => has(`compensation-${person.id}`) && { key: `compensation-${person.id}`, question: `${person.name || '氏名未入力'}さんは、代わりに払うお金を用意できますか。`, answers: ['□ 用意できる', `□ 難しい${BLANK}`] }),
    has('no-executor') && { key: 'executor', question: '遺言のとおりに手続きをする方（遺言執行者）を、どなたにお願いしますか。', answers: [...names, `□ 専門家など${BLANK}`] },
  ];
  return {
    family: [
      { key: 'testator', relation: 'ご本人', name: line([testator.name, testator.kana]), born: toWareki(testator.birthDate), address: testator.address },
      ...body.persons.map((person) => ({
        key: person.id, relation: person.relationLabel || (person.kind === 'corporation' ? '法人' : ''), name: line([person.name, person.kana]),
        born: person.deceased ? line([toWareki(person.birthDate), `（亡くなった日 ${toWareki(person.deathDate) || '　　　　　'}）`]) : toWareki(person.birthDate), address: person.address,
      })),
    ],
    assets: filledGroups(body.assets).map((group) => ({
      key: group.section, label: `${group.label}　${groupNote(group)}`,
      rows: group.assets.map((asset) => ({
        key: asset.id, what: `${ASSET_TYPES[asset.type].label}\n${assetTitle(asset)}`, value: asset.value === null ? '' : yenText(asset.value),
        missing: missingFields(asset).map((field) => `${field.label}（　　　　　　　　）`).join('\n'),
      })),
    })),
    debts: body.debts.map((debt) => ({ key: debt.id, what: line([debt.name, debt.creditor]), value: debt.balance === null ? '' : yenText(debt.balance) })),
    decisions: decisions.filter((entry) => entry !== false),
    questions: QUESTIONS,
    documents: requiredDocuments(body, heirs),
  };
}

export interface CheckSheetTable { key: string; title: string; widths: number[]; head: string[]; rows: string[][]; amount?: number }

/** 印刷と Word が同じ表を使う。1つだけの行は、端から端までの見出し。幅は mm（A4 縦の本文幅 178mm） */
export function checkSheetTables(sheet: CheckSheet): CheckSheetTable[] {
  const asked = (rows: CheckSheet['questions']) => rows.map((row) => [row.question, row.answers.join('\n')]);
  return [
    { key: 'family', title: 'ご家族と、財産を受け取る方', widths: [12, 20, 46, 38, 62], head: ['確認', '続柄', 'お名前', '生年月日', '住所'], rows: sheet.family.map((row) => ['□', row.relation, row.name, row.born, row.address]) },
    { key: 'assets', title: '財産', widths: [12, 78, 32, 56], head: ['確認', '財産', '評価額', '足りないところ・違うところ'], amount: 2, rows: sheet.assets.flatMap((group) => [[group.label], ...group.rows.map((row) => ['□', row.what, row.value, row.missing])]) },
    { key: 'debts', title: '借入金など', widths: [12, 78, 32, 56], head: ['確認', '内容と借入先', '残高', '違うところ'], amount: 2, rows: sheet.debts.map((row) => ['□', row.what, row.value, '']) },
    { key: 'decisions', title: 'お決めいただきたいこと', widths: [98, 80], head: ['内容', 'お答え'], rows: asked(sheet.decisions) },
    { key: 'questions', title: 'お聞きしたいこと', widths: [98, 80], head: ['内容', 'お答え'], rows: asked(sheet.questions) },
    { key: 'documents', title: '見せていただきたい書類', widths: [12, 166], head: ['確認', '書類'], rows: sheet.documents.map((label) => ['□', label]) },
  ].filter((table) => table.rows.length > 0);
}
