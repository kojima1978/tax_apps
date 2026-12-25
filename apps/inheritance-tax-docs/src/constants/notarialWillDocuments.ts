// 公正証書遺言を作るときの必要書類（お客様に用意していただくもの・伺う事項）
// サーバの初期マスタからも読むので、別名（@/）を使わず相対で import する
import type { CategoryData } from './documents';

const EMERALD = {
  color: 'text-emerald-700',
  bgColor: 'bg-emerald-50',
  borderColor: 'border-emerald-200',
} as const;

const MEMO = 'メモ書き、または面談のときに口頭でお知らせください。';
const AT_HAND = 'お手元にあるもののコピーをご用意ください。';

export const NOTARIAL_WILL_CATEGORIES: CategoryData[] = [
  {
    id: 'will_identity',
    name: '本人確認・相続関係の書類',
    iconName: 'Users',
    ...EMERALD,
    documents: [
      {
        id: 'will_inkan',
        name: '遺言者（遺言をする方）の印鑑登録証明書',
        description: '発行から3ヶ月以内のもの。作成当日は実印もお持ちください。',
        howToGet: '住所地の市区町村役場で取得できます。',
      },
      {
        id: 'will_testator_koseki',
        name: '遺言者の戸籍謄本',
        description: '生まれてから現在までの連続したものが必要になる場合があります。',
        howToGet: '本籍地の市区町村役場で取得できます。',
        canDelegate: true,
      },
      {
        id: 'will_heir_koseki',
        name: '推定相続人（相続人になる予定の方）の戸籍謄本',
        description: '遺言者との続柄が確認できるもの。遺言者と同じ戸籍に入っている方は、遺言者の戸籍謄本1通で兼ねられます。',
        howToGet: '本籍地の市区町村役場で取得できます。',
        canDelegate: true,
      },
      {
        id: 'will_juminhyo',
        name: '遺言者・相続人の住民票',
        description: '住所の正確な表記を確認するため。マイナンバーの記載がないもの。',
        howToGet: '住所地の市区町村役場で取得できます。',
        canDelegate: true,
      },
      {
        id: 'will_legatee',
        name: '受遺者（相続人以外で財産を受け取る方）の住民票',
        description: '氏名・住所・生年月日を正確に特定するため。受け取る方が法人のときは、法人の登記事項証明書（登記簿謄本）。',
        howToGet: '受け取る方の住所地の市区町村役場で取得できます（法人は法務局）。',
      },
    ],
  },
  {
    id: 'will_real_estate',
    name: '不動産の資料（不動産がある場合）',
    iconName: 'Building',
    ...EMERALD,
    documents: [
      {
        id: 'will_touki',
        name: '登記事項証明書（登記簿謄本）',
        description: '土地・建物すべての分。',
        howToGet: '法務局で取得できます。',
        canDelegate: true,
      },
      {
        id: 'will_kotei_shisan',
        name: '固定資産税の納税通知書・課税明細書',
        description: '評価額の算出と、記載漏れを防ぐために必要です。',
        howToGet: '毎年春頃に市区町村から届きます。お手元にあるもののコピーをご用意ください。',
      },
      {
        id: 'will_nayose',
        name: '名寄帳',
        description: '非課税の私道など、納税通知書に載らない不動産の漏れを防ぐため。',
        howToGet: '不動産の所在地の市区町村役場で取得できます。',
        canDelegate: true,
      },
    ],
  },
  {
    id: 'will_financial',
    name: '預貯金・有価証券の資料',
    iconName: 'CreditCard',
    ...EMERALD,
    documents: [
      {
        id: 'will_tsucho',
        name: '預貯金通帳のコピー',
        description: '表紙と表紙裏（支店名・口座番号・名義人がわかるページ）。',
        howToGet: AT_HAND,
      },
      {
        id: 'will_net_bank',
        name: 'ネット銀行の画面のコピー',
        description: '銀行名・支店名・口座番号・口座種別がわかる画面。',
        howToGet: 'ログイン後の口座情報の画面を印刷、または画面の画像をご用意ください。',
      },
      {
        id: 'will_securities',
        name: '証券会社の取引残高報告書',
        description: '金融機関名・口座番号・銘柄がわかるもの。',
        howToGet: AT_HAND,
      },
    ],
  },
  {
    id: 'will_other_assets',
    name: 'その他の財産・債務の資料（あてはまるもの）',
    iconName: 'FileText',
    ...EMERALD,
    documents: [
      {
        id: 'will_insurance',
        name: '生命保険証券のコピー',
        description: '受取人の確認と、契約内容の把握のため。',
        howToGet: AT_HAND,
      },
      {
        id: 'will_loan',
        name: '借入金・ローンの返済予定表',
        description: '債務を誰が引き継ぐかを遺言に記載する場合。',
        howToGet: AT_HAND,
      },
      {
        id: 'will_car',
        name: '自動車検査証（車検証）のコピー',
        description: '自動車を特定して譲る場合。',
        howToGet: AT_HAND,
      },
      {
        id: 'will_company_stock',
        name: '自社株・事業用資産の資料',
        description: '会社の決算書、株主名簿など。',
        howToGet: AT_HAND,
      },
    ],
  },
  {
    id: 'will_witness_executor',
    name: '証人・遺言執行者の資料',
    iconName: 'Users',
    ...EMERALD,
    documents: [
      {
        id: 'will_witness_id',
        name: '証人になる方2名の住民票（または運転免許証等のコピー）',
        description: '証人をお客様で手配される場合。未成年の方、推定相続人・受遺者とその配偶者・直系血族の方は証人になれません。',
        howToGet: '証人になる方にご用意いただいてください。',
      },
      {
        id: 'will_witness_job',
        name: '証人になる方2名の職業のメモ',
        description: '証人をお客様で手配される場合。',
        howToGet: MEMO,
      },
      {
        id: 'will_executor',
        name: '遺言執行者になる方の住民票',
        description: '相続人以外の方を指定する場合。住民票の代わりに、正確な氏名・住所・生年月日・職業のメモでも結構です。',
        howToGet: '遺言執行者になる方にご用意いただいてください。',
      },
    ],
  },
  {
    id: 'will_hearing',
    name: 'お決めいただくこと・お伺いすること',
    iconName: 'FileText',
    ...EMERALD,
    documents: [
      {
        id: 'will_allocation',
        name: '財産の分け方（配分案）',
        description: '誰に、どの財産を、どの割合で渡すか。',
        howToGet: MEMO,
      },
      {
        id: 'will_executor_choice',
        name: '遺言執行者を誰にするか',
        description: '相続人の中から選ぶか、専門家にするか。',
        howToGet: MEMO,
      },
      {
        id: 'will_message',
        name: '付言事項の内容',
        description: 'ご家族への感謝や、配分の理由などのメッセージ。',
        howToGet: MEMO,
      },
      {
        id: 'will_substitute',
        name: '予備的遺言の希望',
        description: '財産を受け取る方が先に亡くなっていた場合、次に誰に渡すか。',
        howToGet: MEMO,
      },
      {
        id: 'will_ritual',
        name: '祭祀承継者の指定',
        description: 'お墓や仏壇を誰が引き継ぐか。',
        howToGet: MEMO,
      },
    ],
  },
];
