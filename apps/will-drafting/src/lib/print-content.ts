import { activeShares, hasAmounts, isWhole, shareLabel } from './allocation';
import { assetTitle } from './asset-types';
import { countByLevel, type CheckItem } from './checks';
import { resolveActor, type Composition } from './compose';
import { fractionYen, yenText } from './format';
import { compare, formatFraction, frac, ZERO } from './fraction';
import type { HeirResult } from './heirs';
import type { ReserveResult } from './reserve';
import { DISPOSITION_MODES, type CaseBody, type Disposition, type Portion, type Share } from './schema';

/** 印刷物の中身。印刷の画面と Word が同じものを使う（SPEC 8章） */

export const NOT_A_WILL = '検討資料（遺言書ではありません）';

/** 財産目録以外の紙面に出す、まだ済んでいないことの印 */
export function statusMarks(composition: Composition, checks: CheckItem[]): string {
  const fixes = countByLevel(checks, 'fix');
  return [
    NOT_A_WILL,
    composition.usedTemplates.some((template) => !template.confirmed) && '定型文 未確認',
    fixes > 0 && `直すところが ${fixes}件 残っています`,
  ].filter(Boolean).join('　／　');
}

export const HOLOGRAPH_WARNING = '下書き ── この紙に署名・押印しても、遺言書にはなりません';
export const HOLOGRAPH_RULES = [
  '財産目録を除き、全文・日付・氏名を、遺言をする本人が手書きします。代筆やパソコンでは無効になります。',
  '日付は「令和○年○月○日」と書きます。「吉日」では無効になります。',
  '氏名の後に押印します。',
  '書き間違えたときは、新しい用紙に書き直すことをお勧めします（訂正には決まった方式があります）。',
  '夫婦であっても、2人以上が同じ書面で遺言をすることはできません。',
  '財産目録を印刷して添えるときは、目録のすべてのページに本人が署名し、押印します。',
];
export const DOCUMENTS_NOTE = '必要書類は公証役場によって違うことがあります。事前に公証役場へ確認してください。';
export const WITNESS_NOTE = '未成年者、推定相続人・受遺者とその配偶者・直系血族、公証人の配偶者・四親等内の親族・書記・使用人は、証人になれません（民法974条）。';

type SignatureRow = [label: string, value: string];
const BLANK_DATE: SignatureRow = ['日付', '令和　　年　　月　　日'];
export const signatureRows = (body: CaseBody, kind: 'holograph' | 'notarial'): SignatureRow[] =>
  kind === 'holograph' ? [BLANK_DATE, ['住所', ''], ['氏名', '']] : [BLANK_DATE, ['住所', body.testator.address], ['氏名', body.testator.name]];

export interface NotarialPerson { key: string; roles: string; name: string; birthDate: string; address: string; occupation: string }

/** 公正証書の関係者一覧 */
export function notarialPeople(body: CaseBody, heirs: HeirResult): NotarialPerson[] {
  const { testator, provisions } = body;
  const heirIds = new Set(heirs.heirs.map((heir) => heir.personId));
  const receivers = new Set(body.dispositions.flatMap((item) => activeShares(item).map((share) => share.personId)));
  if (provisions.residence.enabled && provisions.residence.personId) receivers.add(provisions.residence.personId);
  const reserves = new Set(body.dispositions.flatMap((item) => activeShares(item).flatMap((share) => share.fallback.kind === 'persons' ? share.fallback.persons.map((entry) => entry.personId) : [])));
  const executorIds = [provisions.executor.primary?.personId, provisions.executor.next?.personId];
  return [
    { key: 'testator', roles: '遺言者', name: testator.name, birthDate: testator.birthDate, address: testator.address, occupation: testator.occupation },
    ...body.persons.flatMap((person) => {
      const roles = [
        heirIds.has(person.id) && '推定相続人', receivers.has(person.id) && '受け取る人', reserves.has(person.id) && '予備の受取人',
        executorIds[0] === person.id && '遺言執行者', executorIds[1] === person.id && '予備の遺言執行者', provisions.rites.personId === person.id && '祭祀の主宰者',
      ].filter(Boolean);
      return roles.length === 0 ? [] : [{ ...person, key: person.id, roles: roles.join('・'), name: `${person.name || '氏名未入力'}（${person.relationLabel}）` }];
    }),
    ...([['遺言執行者', provisions.executor.primary], ['予備の遺言執行者', provisions.executor.next]] as const).flatMap(([roles, actor]) =>
      actor && !actor.personId ? [{ ...resolveActor(body, actor), key: roles, roles }] : []),
  ];
}

/** 関係者一覧に反映される情報のうち、まだ空欄の項目。法人の生年月日と職業は対象外。 */
export function notarialMissingDetails(body: CaseBody, heirs: HeirResult) {
  return notarialPeople(body, heirs).flatMap((person) => {
    const registered = body.persons.find((entry) => entry.id === person.key);
    const external = person.key === '遺言執行者' ? body.provisions.executor.primary : person.key === '予備の遺言執行者' ? body.provisions.executor.next : null;
    const corporation = registered?.kind === 'corporation' || external?.isCorporation === true;
    const fields = [!corporation && !person.birthDate && '生年月日', !person.address.trim() && (corporation ? '所在地' : '住所'), !corporation && !person.occupation.trim() && '職業'].filter(Boolean);
    if (fields.length === 0) return [];
    return [{ key: person.key, name: person.name || '氏名未入力', fields, tab: external ? 'allocation' : 'family', anchor: external ? 'executor' : registered ? `person-${registered.id}` : 'testator' }];
  });
}

/** 説明資料の「誰に何を渡すか」と、その下の一行・相談事項 */
export function summaryContent(body: CaseBody, checks: CheckItem[]) {
  const nameOf = (id: string) => body.persons.find((person) => person.id === id)?.name || '氏名未入力';
  const people = (portions: Portion[]) => portions.map((portion) => `${nameOf(portion.personId)}${portions.length > 1 ? ` ${formatFraction(frac(portion.n, portion.d))}` : ''}`).join('、');
  const reserveOf = (shares: Share[]) => shares.flatMap((share) =>
    share.fallback.kind === 'children' ? [`${nameOf(share.personId)}の子`] : share.fallback.kind === 'persons' ? [people(share.fallback.persons)] : []).join('／');
  const labelOf = (item: Disposition) => isWhole(item) ? { residue: 'その他の財産すべて', all: '財産すべて', ratio: '財産すべて（割合で）' }[item.mode as 'residue' | 'all' | 'ratio']
        : `${item.assetIds.flatMap((id) => { const asset = body.assets.find((entry) => entry.id === id); return asset ? [assetTitle(asset)] : []; }).join('、')}${item.mode === 'liquidate' ? `（${DISPOSITION_MODES.liquidate}）` : ''}`;
  const placed = body.dispositions.filter((item) => activeShares(item).length > 0);
  const { residence, executor, rites } = body.provisions;
  return {
    rows: placed.map((item) => ({
      key: item.id,
      what: labelOf(item),
      who: hasAmounts(item) ? activeShares(item).map((share) => `${nameOf(share.personId)} ${shareLabel(item, share)}`).join('、') : people(activeShares(item)),
      next: reserveOf(activeShares(item)) || '決めていない',
    })),
    conditions: placed.flatMap((item) => item.obligations.map((entry) => ({
      key: entry.id,
      what: labelOf(item),
      text: entry.kind === 'compensation'
        ? `${nameOf(entry.payerId ?? '')}が${nameOf(entry.payeeId ?? '')}へ${entry.amount === null ? '金額未定' : yenText(entry.amount)}を支払う${entry.months ? `（相続開始から${entry.months}か月以内）` : ''}`
        : `${nameOf(entry.payerId ?? '')}へのお願い: ${entry.content || '未定'}`,
    }))),
    others: [
      residence.enabled && residence.personId && `配偶者居住権を ${nameOf(residence.personId)} に`,
      executor.primary && `遺言執行者: ${resolveActor(body, executor.primary).name || '氏名未入力'}`,
      rites.personId && `祭祀（お墓・仏壇など）を守る人: ${nameOf(rites.personId)}`,
    ].filter(Boolean).join('　／　'),
    topics: [...new Set(checks.filter((item) => item.level !== 'fix').map((item) => item.title))],
  };
}

export const RESERVE_NOTE = '評価額をもとにした目安です。相続のときの価額で変わります。';

/** 人ごとの合計・法定相続分・遺留分・不足額。process を付けると計算の途中も出す */
export function reserveTable(body: CaseBody, reserve: ReserveResult, process = false) {
  const ready = reserve.blockers.length === 0;
  return {
    columns: ['受け取る額', ...(process ? ['受けた贈与', '未定分の相続分', '承継する債務'] : []), '法定相続分', '遺留分', '遺留分の額', '不足額'],
    rows: reserve.rows.map((row) => {
      const person = body.persons.find((entry) => entry.id === row.personId);
      const short = ready && compare(row.shortage, ZERO) > 0;
      const guarded = row.isHeir && compare(row.reserve, ZERO) > 0;
      const ifReady = (text: string) => !guarded ? '－' : ready ? text : '計算できません';
      return {
        key: row.personId, name: person?.name || '氏名未入力', note: `${person?.relationLabel ?? ''}${row.isHeir ? '' : '（相続人でない）'}`, short: guarded && short,
        cells: [
          fractionYen(row.received), ...(process ? [fractionYen(row.gifts), fractionYen(row.undecided), fractionYen(row.debts)] : []),
          row.isHeir ? formatFraction(row.share) : '－', guarded ? formatFraction(row.reserve) : 'なし',
          ifReady(fractionYen(row.reserveAmount)), ifReady(short ? fractionYen(row.shortage) : 'なし'),
        ],
      };
    }),
  };
}
