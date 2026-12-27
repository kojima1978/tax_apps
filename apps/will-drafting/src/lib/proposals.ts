import { activeShares, dispositionOfAsset, shareLabel, wholeDisposition } from './allocation';
import { ASSET_CATEGORIES, ASSET_TYPES, assetCategoryOf, assetTitle } from './asset-types';
import { aboutYen, yenText } from './format';
import { add, compare, floorYen, frac, mul, sub, sum, ZERO, type Fraction } from './fraction';
import type { HeirResult } from './heirs';
import { computeReserve } from './reserve';
import type { CaseBody, Disposition, Obligation, Person, Share } from './schema';

/**
 * お客様に見せる「分け方の比べ方」（SPEC 2.8）。
 * それぞれの分け方を仮の案件に組み立て、金額と遺留分は本番と同じ computeReserve に計算させる。
 */

export const PROPOSALS = {
  none: {
    title: '遺言を書かない',
    how: '相続人の全員で話し合って分け方を決めます（遺産分割協議）。',
    good: ['準備がいりません'],
    care: ['1人でも反対すると決まりません', '相続人でない方には渡せません', '話し合いが済むまで、預金や不動産の手続きが進みにくくなります'],
    suits: '相続人が1人だけ、または分け方に争いのないご家族',
  },
  current: {
    title: '財産ごとに決める',
    how: '自宅は配偶者、預金は長男のように、財産ごとに受け取る人を決めます。',
    good: ['だれが何を受け取るかがはっきりします', '自宅や会社の株を、使う人に残せます'],
    care: ['受け取る額に差が出やすくなります', '書いていない財産が残らないよう「残り全部」の行き先も決めます'],
    suits: '自宅や事業など、継ぐ人を決めておきたい財産のあるご家庭',
  },
  ratio: {
    title: '割合で決める',
    how: '「妻に2分の1、子に4分の1ずつ」のように、全部の財産を割合で分けます。',
    good: ['財産が増えたり減ったりしても書き直さずにすみます', '割合のうえで公平にできます'],
    care: ['だれがどの財産を受け取るかは、亡くなった後に話し合います', '不動産が共有になると、売るときに全員の同意がいります'],
    suits: '預貯金が中心で、相続人どうしの仲がよいご家庭',
  },
  liquidate: {
    title: '不動産を売って分ける',
    how: '遺言執行者が不動産を売り、かかった費用を引いた残りのお金を割合で分けます。',
    good: ['分けにくい不動産を1円単位で分けられます', '不動産が共有になりません'],
    care: ['売る費用と、売った利益への税金がかかります', '売れる値段と時期は決められません', '住んでいる方がいる家には向きません'],
    suits: '自宅を継ぐ人がいないご家庭',
  },
  compensation: {
    title: '1人が受け取り、お金で調整する',
    how: '1人が財産を受け取り、その代わりにほかの方へお金（代償金）を払います。',
    good: ['自宅や事業を分けずに残せます', 'ほかの方にもお金で報いることができます'],
    care: ['受け取る人に、払うお金の用意がいります', 'いつまでに払うかも決めておきます'],
    suits: '財産の多くが自宅や会社の株で、継ぐ人が決まっているご家庭',
  },
  all: {
    title: '全部を1人に渡す',
    how: 'すべての財産を1人が受け取ります。',
    good: ['手続きがいちばん簡単です', '残された配偶者の暮らしを守れます'],
    care: ['ほかの相続人から遺留分のお金を求められることがあります', 'その人が先に亡くなったときの行き先も決めておきます'],
    suits: 'お子さんのいないご夫婦など、任せたい人が1人のご家庭',
  },
} as const satisfies Record<string, { title: string; how: string; good: string[]; care: string[]; suits: string }>;
export type ProposalKey = keyof typeof PROPOSALS;
export const PROPOSAL_KEYS = Object.keys(PROPOSALS) as ProposalKey[];

/** 代償金の決め方 */
export const COMPENSATION_BASES = { legal: '法定相続分にあたる額', reserve: '遺留分に足りない額' } as const;
export type CompensationBasis = keyof typeof COMPENSATION_BASES;

export interface ProposalOptions { personId: string | null; basis: CompensationBasis }

export interface ProposalRow {
  personId: string;
  /** 手元に残る額（決めていない財産は法定相続分で分け、債務を引いた後） */
  net: number;
  /** 遺留分に足りない額。0 は不足なし */
  shortage: number;
}
export interface Proposal {
  key: ProposalKey;
  /** 見出しの下に添える、この案での決め方（受け取る人・割合の根拠） */
  condition: string;
  body: CaseBody;
  /** 金額を出せない理由 */
  blockers: string[];
  rows: ProposalRow[];
  payments: { payeeId: string; amount: number }[];
}

const toShare = (personId: string, share: Fraction): Share => ({ personId, n: Number(share.n), d: Number(share.d), amount: null, fallback: { kind: 'none', persons: [] } });
const ceilYen = (value: Fraction): number => Number((value.n + value.d - 1n) / value.d);

/** 1人に渡す案で選べる人。相続人の順、配偶者が先頭 */
export function proposalCandidates(body: CaseBody, heirs: HeirResult): Person[] {
  const heirIds = new Set(heirs.heirs.map((heir) => heir.personId));
  const rank = (person: Person) => person.relation === 'spouse' ? 0 : heirIds.has(person.id) ? 1 : 2;
  return body.persons.filter((person) => !person.deceased && !person.excluded).sort((a, b) => rank(a) - rank(b));
}

/** その案を出せない理由。空なら出せる */
export function unavailableReason(key: ProposalKey, body: CaseBody, heirs: HeirResult): string {
  if (key === 'current') return body.dispositions.some((item) => item.shares.length > 0) ? '' : '「③ 分け方」がまだ決まっていません';
  if (key === 'all') return proposalCandidates(body, heirs).length > 0 ? '' : '受け取る人がいません';
  if (heirs.heirs.length === 0) return '相続人の割合が決まっていません';
  if (key === 'liquidate' && !body.assets.some((asset) => ASSET_TYPES[asset.type].section === 'realEstate')) return '不動産がありません';
  if (key === 'compensation' && heirs.heirs.length < 2) return '代償金を払う相手がいません';
  return '';
}

export function buildProposal(key: ProposalKey, body: CaseBody, heirs: HeirResult, today: string, options: ProposalOptions, makeId: () => string): Proposal {
  const nameOf = (id: string | null) => body.persons.find((person) => person.id === id)?.name || '氏名未入力';
  // 「いまの案」のほかは、債務の分担と配偶者居住権の指定を外し、分け方だけの違いを比べる
  const variant = (dispositions: Disposition[]): CaseBody => ({
    ...body, dispositions,
    provisions: { ...body.provisions, debts: { shares: [] }, residence: { ...body.provisions.residence, enabled: false } },
  });
  const legal = () => heirs.heirs.map((heir) => toShare(heir.personId, heir.share));
  const candidates = proposalCandidates(body, heirs);
  const receiver = candidates.find((person) => person.id === options.personId)?.id ?? candidates[0]?.id ?? null;
  const toOne = (obligations: Obligation[] = []): CaseBody => variant(receiver === null ? [] : [
    { id: makeId(), mode: 'all', assetIds: [], shares: [toShare(receiver, frac(1))], obligations },
  ]);
  const extraBlockers: string[] = [];
  let payments: Proposal['payments'] = [];

  const build = (): { body: CaseBody; condition: string } => {
    if (key === 'current') return { body, condition: '「いまの案」の金額' };
    if (key === 'none') return { body: variant([]), condition: '法定相続分で分けた場合の金額' };
    if (key === 'ratio') return { body: variant([{ id: makeId(), mode: 'ratio', assetIds: [], shares: legal(), obligations: [] }]), condition: '法定相続分の割合にした場合の金額' };
    if (key === 'liquidate') {
      const sold = body.assets.filter((asset) => ASSET_TYPES[asset.type].section === 'realEstate');
      return {
        body: variant([
          ...sold.map((asset): Disposition => ({ id: makeId(), mode: 'liquidate', assetIds: [asset.id], shares: legal(), obligations: [] })),
          { id: makeId(), mode: 'residue', assetIds: [], shares: legal(), obligations: [] },
        ]),
        condition: '法定相続分の割合にした場合の金額（売る費用と税金を引く前）',
      };
    }
    if (key === 'all') return { body: toOne(), condition: `${nameOf(receiver)} 様が受け取る場合の金額` };
    const base = computeReserve(toOne(), heirs, today);
    const net = sub(base.assetTotal, base.debtTotal);
    // 計算の元がそろわないうちは、代償金の額も決まらない
    if (base.blockers.length === 0) {
      payments = base.rows.filter((row) => row.isHeir && row.personId !== receiver).map((row) => ({
        payeeId: row.personId,
        amount: options.basis === 'legal' ? floorYen(mul(net, row.share)) : compare(row.reserve, ZERO) > 0 ? ceilYen(row.shortage) : 0,
      })).filter((entry) => entry.amount > 0);
    } else extraBlockers.push(...base.blockers);
    return {
      body: toOne(payments.map((entry) => ({ id: makeId(), kind: 'compensation', payerId: receiver, payeeId: entry.payeeId, amount: entry.amount, months: null, content: '' }))),
      condition: `${nameOf(receiver)} 様が受け取り、ほかの方へ「${COMPENSATION_BASES[options.basis]}」を払う場合の金額`,
    };
  };

  const { body: next, condition } = build();
  const result = computeReserve(next, heirs, today);
  return {
    key, condition, body: next, payments,
    blockers: [...new Set([...extraBlockers, ...result.blockers])],
    rows: result.rows.map((row) => ({
      personId: row.personId,
      net: floorYen(sub(add(row.received, row.undecided), row.debts)),
      shortage: row.isHeir && compare(row.reserve, ZERO) > 0 && compare(row.shortage, ZERO) > 0 ? floorYen(row.shortage) : 0,
    })),
  };
}

/** 代償金に充てられる預貯金の合計 */
export const depositTotal = (body: CaseBody): number =>
  floorYen(sum(body.assets.filter((asset) => asset.type === 'deposit').map((asset) => frac(asset.value ?? 0))));

/** 選んだ案を「③ 分け方」へ移す。債務の分担と配偶者居住権は、比べたときと同じく外れる */
export const applyProposal = (body: CaseBody, proposal: Proposal): CaseBody => ({
  ...body, dispositions: proposal.body.dispositions, provisions: proposal.body.provisions,
});

/** 表の1マス。1要素が1行（箇条書きの行は bullet） */
export interface ProposalTableRow { label: string; kind: 'text' | 'bullet' | 'amount'; cells: string[][] }
export interface ProposalAssetRow { id: string; label: string; value: string; cells: string[][] }
export interface ProposalAssetGroup { id: string; label: string; rows: ProposalAssetRow[] }
export interface ProposalAssetComparison {
  common: string[][];
  groups: ProposalAssetGroup[];
}

export interface ProposalTable {
  titles: string[];
  assets: ProposalAssetComparison;
  rows: ProposalTableRow[];
  /** 表の下に置く注記 */
  notes: string[];
}

/** 各案で指定されている受取人を財産ごとに比較する。全財産に共通する長い割合は表の先頭にまとめる。 */
function assetComparison(body: CaseBody, proposals: Proposal[]): ProposalAssetComparison {
  const nameOf = (id: string) => body.persons.find((person) => person.id === id)?.name || '氏名未入力';
  const portions = (item: Disposition | undefined) => activeShares(item).map((share) => `${nameOf(share.personId)} ${shareLabel(item, share)}`);
  const whole = proposals.map((proposal) => wholeDisposition(proposal.body));
  const common = whole.map((item) => activeShares(item).length > 2 ? portions(item) : []);
  const groups = ASSET_CATEGORIES.map((category): ProposalAssetGroup => ({
    id: category.id, label: category.label,
    rows: body.assets.filter((asset) => assetCategoryOf(asset.type).id === category.id).map((asset) => ({
      id: asset.id,
      label: assetTitle(asset),
      value: asset.value === null ? '未評価' : yenText(asset.value),
      cells: proposals.map((proposal, column) => {
        if (proposal.key === 'none') return ['相続人で協議'];
        const individual = dispositionOfAsset(proposal.body, asset.id);
        const item = individual ?? whole[column];
        if (!item || activeShares(item).length === 0) return ['未決定'];
        const useCommon = common[column].length > 0 && (item === whole[column] || proposal.key === 'liquidate');
        const who = useCommon ? ['共通の割合'] : portions(item);
        return [
          ...(item.mode === 'liquidate' ? ['売って分ける'] : []),
          ...who,
          ...(individual?.obligations.some((entry) => entry.kind === 'compensation') ? ['代償金あり'] : []),
          ...(individual?.obligations.some((entry) => entry.kind === 'burden') ? ['条件あり'] : []),
          ...(individual?.shares.some((share) => share.fallback.kind !== 'none') ? ['予備の指定あり'] : []),
        ];
      }),
    })),
  })).filter((group) => group.rows.length > 0);
  return { common, groups };
}

/** 画面・印刷・Word で同じ表になるよう、中身をここで決める */
export function proposalTable(body: CaseBody, proposals: Proposal[]): ProposalTable {
  const ready = proposals.filter((proposal) => proposal.blockers.length === 0);
  const ids = new Set(ready.flatMap((proposal) => proposal.rows.map((row) => row.personId)));
  const people = body.persons.filter((person) => ids.has(person.id));
  const nameOf = (id: string) => body.persons.find((person) => person.id === id)?.name || '氏名未入力';
  const amounts = (cell: (proposal: Proposal) => string[]) => proposals.map((proposal) => proposal.blockers.length > 0 ? ['計算できません'] : cell(proposal));
  const compensations = (proposal: Proposal) => proposal.body.dispositions.flatMap((item) => item.obligations.filter((entry) => entry.kind === 'compensation'));
  const paid = proposals.some((proposal) => compensations(proposal).length > 0);
  const rows: ProposalTableRow[] = [
    { label: 'どんな方法か', kind: 'text', cells: proposals.map(({ key }) => [PROPOSALS[key].how]) },
    { label: 'よいところ', kind: 'bullet', cells: proposals.map(({ key }) => [...PROPOSALS[key].good]) },
    { label: '気をつけること', kind: 'bullet', cells: proposals.map(({ key }) => [...PROPOSALS[key].care]) },
    { label: '向いているご家庭', kind: 'text', cells: proposals.map(({ key }) => [PROPOSALS[key].suits]) },
    ...(ready.length === 0 ? [] : [
      { label: '金額の前提', kind: 'text' as const, cells: proposals.map((proposal) => [proposal.condition]) },
      ...people.map((person): ProposalTableRow => ({
        label: `${person.name || '氏名未入力'} 様${person.relationLabel ? `（${person.relationLabel}）` : ''}`, kind: 'amount',
        cells: amounts((proposal) => [aboutYen(proposal.rows.find((row) => row.personId === person.id)?.net ?? 0)]),
      })),
      ...(paid ? [{ label: '払う代償金', kind: 'text' as const, cells: amounts((proposal) => {
        const entries = compensations(proposal);
        if (entries.length === 0) return ['なし'];
        return [
          ...entries.map((entry) => {
            const payer = entry.payerId ? nameOf(entry.payerId) : '支払う人未定';
            const payee = entry.payeeId ? nameOf(entry.payeeId) : '受取人未定';
            return `${proposal.key === 'current' ? `${payer} 様から ` : ''}${payee} 様へ ${entry.amount === null ? '金額未定' : aboutYen(entry.amount)}`;
          }),
          `（いまの預貯金は ${aboutYen(depositTotal(body))}）`,
        ];
      }) }] : []),
      { label: '遺留分に足りない額', kind: 'text' as const, cells: amounts((proposal) => {
        const short = proposal.rows.filter((row) => row.shortage > 0);
        return short.length === 0 ? ['なし'] : short.map((row) => `${nameOf(row.personId)} 様 ${aboutYen(row.shortage)}`);
      }) },
    ]),
  ];
  return {
    titles: proposals.map(({ key }) => PROPOSALS[key].title), assets: assetComparison(body, proposals), rows,
    notes: ready.length === 0 ? ['財産の評価額などがそろうと、お一人ごとの金額の目安もお見せできます。'] : [
      `金額は、いまの評価額をもとに、手元に残る額${body.debts.length > 0 ? '（借入金などを引いた後）' : ''}を1万円単位で示した目安です。相続のときの価額で変わります。相続税は入っていません。`,
      '遺留分は、一定の相続人に法律で守られた最低限の取り分です。足りないときは、その分のお金を求められることがあります。',
      ...(body.gifts.some((gift) => gift.specialBenefit) ? ['生前に受けた贈与は、金額に足していません。遺留分の計算には入れています。'] : []),
    ],
  };
}
