import type { DocListType } from './index';

export type Notice = { text: string; strong?: boolean };

export type ListNotices = {
  /** 資料の渡し方（印刷・Excel の上の注意書き） */
  handling: string;
  /** Excel の上の注意書きにだけ足す文 */
  excelExtra: string[];
  /** 印刷の下の「ご留意事項」 */
  printCautions: Notice[];
  /** Excel の下の「ご留意事項」 */
  excelCautions: string[];
};

const HANDLING = '資料は原本、コピー、データなどどのような形でお送りいただいても結構です。原本はスキャンやコピーを行った後、すべてお返しいたします。';
const ORIGINAL_OR_COPY = '・原本が必要な書類と、コピーで対応可能な書類がございます。ご不明な点は担当者にご確認ください。';
const E_FILING: Notice = { text: '・電子申告を行う場合、原本資料はご返却いたします。', strong: true };
const WITHIN_3_MONTHS = '・公的機関（市役所等）で取得する証明書は、原則として発行後3ヶ月以内のものをご用意ください。';
const NOT_ALL_AT_ONCE = '資料につきましては、一度にすべて揃わなくとも問題ございません。';
const SEND_READY_ONES = 'ご準備できたものからお送りください。';

const excelDefaults = { excelExtra: [], excelCautions: [ORIGINAL_OR_COPY, WITHIN_3_MONTHS] };

const TAX_RETURN: ListNotices = {
  handling: HANDLING,
  ...excelDefaults,
  printCautions: [{ text: ORIGINAL_OR_COPY }, E_FILING, { text: WITHIN_3_MONTHS }],
};

const SIMPLE: ListNotices = {
  handling: HANDLING,
  ...excelDefaults,
  printCautions: [{ text: NOT_ALL_AT_ONCE }, { text: SEND_READY_ONES }],
};

const NOTARIAL_WILL_CAUTIONS = [
  '・印鑑登録証明書は、公正証書を作成する日の時点で発行後3ヶ月以内のものが必要です。作成の時期に合わせてご取得ください。',
  '・あてはまる財産や事情がない項目は、ご用意いただく必要はございません。',
  '・公証役場によっては、このほかの資料をお願いすることがございます。',
  `・${NOT_ALL_AT_ONCE}${SEND_READY_ONES}`,
];

/** 種別ごとの注意書き。印刷と Excel の両方がここを読む */
export const LIST_NOTICES: Record<DocListType, ListNotices> = {
  'income-tax': TAX_RETURN,
  'gift-tax': TAX_RETURN,
  'inheritance-tax': {
    handling: HANDLING,
    excelExtra: ['・身分関係書類は原則として相続開始日から10日を経過した日以後に取得したものが必要となります。'],
    excelCautions: excelDefaults.excelCautions,
    printCautions: [{ text: ORIGINAL_OR_COPY }, E_FILING, { text: `・${NOT_ALL_AT_ONCE}` }, { text: SEND_READY_ONES }],
  },
  'simplified': SIMPLE,
  'unlisted-stock': SIMPLE,
  'notarial-will': {
    handling: '印鑑登録証明書・戸籍謄本・住民票は原本をご用意ください。そのほかの資料はコピーやデータでも結構です。通帳・証券などの原本をお預かりしたときは、コピー後にお返しいたします。',
    excelExtra: [],
    printCautions: NOTARIAL_WILL_CAUTIONS.map((text) => ({ text })),
    excelCautions: NOTARIAL_WILL_CAUTIONS,
  },
};
