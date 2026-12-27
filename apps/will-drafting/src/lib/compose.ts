import { activeShares, childrenOf, hasAmounts, isWhole, portionOf, ratioShares } from './allocation';
import { ASSET_TYPES, detailText, type AssetSection } from './asset-types';
import { CLAUSE_DEFS, fillTemplate, type ClauseId, type ClauseTemplate } from './clause-templates';
import { toWareki } from './dates';
import { equals, fractionInWords, ONE, type Fraction } from './fraction';
import { determineHeirs } from './heirs';
import type { Actor, Asset, CaseBody, Disposition, Person, Portion, Share } from './schema';

/** 文案の組み立て（SPEC 7章）。入力だけから毎回作り、手直しは最後に重ねる。 */

export type DraftStyle = 'notarial' | 'holograph';

export const SECTIONS = {
  preamble: '前文',
  revocation: '前の遺言の撤回',
  realEstate: '不動産',
  financial: '預貯金・有価証券',
  other: 'その他の財産',
  liquidate: '売って分ける財産',
  whole: '残り全部',
  obligation: '代償金・負担',
  fallback: '予備の受取人',
  debts: '債務・葬儀費用',
  rites: '祭祀',
  executor: '遺言執行者',
  message: '付言事項',
} as const;
export type ClauseSection = keyof typeof SECTIONS;

export interface ComposedClause {
  key: string;
  section: ClauseSection;
  /** 前文と付言事項は番号なし */
  number: number | null;
  /** 印刷する文（手直しがあればその文） */
  text: string;
  /** いまの入力から組み立てた文 */
  generated: string;
  /** 条の下に並べる財産の表示。手直しに関係なく、いつも入力から作る */
  items: string[][];
  assetIds: string[];
  templateIds: ClauseId[];
  /** この条で受け取る、相続人でない人の氏名。「相続させる」の検査に使う */
  nonHeirNames: string[];
  overridden: boolean;
  /** 手直しのあとで入力や定型文が変わった */
  stale: boolean;
}

export interface Composition {
  clauses: ComposedClause[];
  /** 元の条がなくなった手直し */
  orphans: CaseBody['overrides'];
  /** 財産目録に載せる財産（番号順） */
  inventory: Asset[];
  usedTemplates: { id: ClauseId; version: number; confirmed: boolean }[];
}

const blank = (label: string) => `［${label} 未入力］`;
const orBlank = (value: string, label: string) => value.trim() || blank(label);
/** 文案では姓と名の間を空けない。英字の氏名の半角の空白は残す */
export const nameInText = (name: string): string => orBlank(name.replace(/　/g, ''), '氏名');
export const labelInText = (person: Pick<Person, 'name' | 'relationLabel'>): string => `${person.relationLabel}${nameInText(person.name)}`;

interface Identity { name: string; birthDate: string; address: string; isCorporation: boolean }
/** 相続人以外を特定する書き方。個人は生年月日と住所、法人は主たる事務所 */
const identified = (target: Identity, label: string): string => target.isCorporation
  ? `${label}（主たる事務所 ${orBlank(target.address, '所在地')}）`
  : `${label}（${orBlank(toWareki(target.birthDate), '生年月日')}生、住所 ${orBlank(target.address, '住所')}）`;
const identityOf = (person: Person): Identity => ({ ...person, isCorporation: person.kind === 'corporation' });

/** 財産の全表示。1行に「項目　内容」 */
export function describeAsset(asset: Asset): string[] {
  const lines = ASSET_TYPES[asset.type].fields.flatMap((field): string[] => {
    if (field.hidden) return [];
    if (field.type === 'check') return asset.details[field.key] === true ? [`（${field.label}）`] : [];
    const value = detailText(asset, field.key);
    if (value === '') {
      const optional = !field.required || (field.key === 'houseNumber' && asset.details.unregistered === true);
      return optional ? [] : [`${field.label}　${blank(field.label)}`];
    }
    const shown = field.type === 'date' ? toWareki(value) || value : value;
    return shown.includes('\n') ? [field.label, ...shown.split('\n').filter((line) => line.trim()).map((line) => `　${line.trim()}`)] : [`${field.label}　${shown}`];
  });
  return [ASSET_TYPES[asset.type].label === 'その他' ? '' : ASSET_TYPES[asset.type].label, ...lines].filter(Boolean);
}

/** 「2条」「2条及び第3」。定型文の「第{条}条」に差し込む */
const joinNumbers = (numbers: number[]): string => numbers.length === 1 ? String(numbers[0])
  : `${numbers.slice(0, -1).map((value, index) => `${index === 0 ? '' : '第'}${value}条`).join('、')}及び第${numbers[numbers.length - 1]}`;

type Recipient = { person: Person; share: Fraction; heir: boolean };
type Values = Record<string, string>;

export function composeWill(body: CaseBody, templates: ClauseTemplate[], style: DraftStyle): Composition {
  const templateById = new Map(templates.map((template) => [template.id, template]));
  const persons = new Map(body.persons.map((person) => [person.id, person]));
  const assets = new Map(body.assets.map((asset) => [asset.id, asset]));
  const heirIds = new Set(determineHeirs(body, new Set(), { ignoreRenunciation: true }).heirs.map((heir) => heir.personId));
  const used = new Set<ClauseId>();
  const render = (id: ClauseId, values: Values): string => {
    used.add(id);
    return fillTemplate(templateById.get(id)?.text ?? CLAUSE_DEFS.find((def) => def.id === id)!.text, values);
  };

  const residence = body.provisions.residence;
  const residencePerson = residence.enabled && residence.personId ? persons.get(residence.personId) : undefined;
  const named = new Set([
    ...body.dispositions.filter((item) => !isWhole(item) && activeShares(item).length > 0).flatMap((item) => item.assetIds),
    ...(residencePerson && residence.buildingAssetId ? [residence.buildingAssetId] : []),
  ]);
  const inventory = body.assets.filter((asset) => named.has(asset.id));
  const itemOf = (assetId: string): string[] => {
    const asset = assets.get(assetId);
    if (!asset) return [];
    if (style === 'notarial') return describeAsset(asset);
    return [`別紙財産目録${inventory.indexOf(asset) + 1}の${ASSET_TYPES[asset.type].noun}`];
  };

  const recipientsOf = (portions: Portion[], heirs: ReadonlySet<string>): Recipient[] => portions.flatMap((entry) => {
    const person = persons.get(entry.personId);
    return person && entry.n > 0 ? [{ person, share: portionOf(entry), heir: heirs.has(person.id) }] : [];
  });
  const recipientLabel = ({ person, heir }: Pick<Recipient, 'person' | 'heir'>) => heir ? labelInText(person) : identified(identityOf(person), labelInText(person));
  /** 「長男Aに」「妻Aに4分の1、長男Bに4分の3の割合で」 */
  const toWhom = (list: Recipient[]): string => {
    if (list.length === 1 && equals(list[0].share, ONE)) return `${recipientLabel(list[0])}に`;
    return `${list.map((entry) => `${recipientLabel(entry)}に${fractionInWords(entry.share)}`).join('、')}の割合で`;
  };
  /** 相続人と相続人以外は言葉が違うので、文を分ける */
  const renderByWord = (list: Recipient[], id: ClauseId, values: Values, otherWord = '遺贈する'): string =>
    [list.filter((entry) => entry.heir), list.filter((entry) => !entry.heir)]
      .filter((group) => group.length > 0)
      .map((group) => render(id, { ...values, 受取人へ: toWhom(group), 渡す言葉: group[0].heir ? '相続させる' : otherWord }))
      .join('');
  const outsiders = (list: Recipient[]): string[] => list.filter((entry) => !entry.heir).map((entry) => nameInText(entry.person.name));

  type Draft = Pick<ComposedClause, 'key' | 'section' | 'items' | 'assetIds' | 'nonHeirNames'> & {
    numbered: boolean;
    /** 条番号が決まってから文を作る */
    write: (numberOf: (keys: string[]) => string) => string;
  };
  const drafts: Draft[] = [];
  const push = (key: string, section: ClauseSection, write: Draft['write'], extra: Partial<Draft> = {}) =>
    drafts.push({ key, section, write, items: [], assetIds: [], nonHeirNames: [], numbered: true, ...extra });

  push('preamble', 'preamble', () => render('preamble', { 遺言者: nameInText(body.testator.name) }), { numbered: false });

  const revocation = body.provisions.revocation;
  if (revocation.status === 'exists') {
    push('revocation', 'revocation', () => revocation.scope === 'all' ? render('revoke-all', {}) : render('revoke-one', {
      作成日: orBlank(toWareki(revocation.date), '作成日'),
      公証役場名: orBlank(revocation.office, '公証役場名'),
      証書番号: orBlank(revocation.number, '証書番号'),
    }));
  }

  // 居住権は、建物を渡す条より前に置く
  if (residencePerson) {
    push('residence', 'realEstate', () => render(residence.term === 'life' ? 'spouse-residence' : 'spouse-residence-years', {
      続柄: residencePerson.relationLabel, 氏名: nameInText(residencePerson.name), 年数: residence.years === null ? blank('年数') : String(residence.years),
    }), {
      items: residence.buildingAssetId ? [itemOf(residence.buildingAssetId)] : [[blank('建物')]],
      assetIds: residence.buildingAssetId ? [residence.buildingAssetId] : [],
      nonHeirNames: heirIds.has(residencePerson.id) ? [] : [nameInText(residencePerson.name)],
    });
  }

  /** 渡し方 → それを書いた条の鍵 */
  const clauseOf = new Map<string, string>();
  const assetOrder = new Map(body.assets.map((asset, index) => [asset.id, index]));
  const placed = body.dispositions
    .filter((item) => !isWhole(item) && activeShares(item).length > 0 && item.assetIds.length > 0)
    .map((item) => ({ ...item, assetIds: [...item.assetIds].sort((a, b) => assetOrder.get(a)! - assetOrder.get(b)!) }))
    .sort((a, b) => assetOrder.get(a.assetIds[0])! - assetOrder.get(b.assetIds[0])!);

  const signature = (item: Disposition): string => JSON.stringify(activeShares(item)
    .map((share) => [share.personId, `${portionOf(share).n}/${portionOf(share).d}`, share.fallback.kind, share.fallback.kind === 'persons' ? share.fallback.persons.map((entry) => [entry.personId, entry.n, entry.d]) : []])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  const giveText = (list: Recipient[]): string => {
    if (list.length !== 1 || !equals(list[0].share, ONE)) return renderByWord(list, 'give-shared', {});
    const { person, heir } = list[0];
    const values = {
      続柄: person.relationLabel, 氏名: nameInText(person.name), 名称: nameInText(person.name),
      生年月日: orBlank(toWareki(person.birthDate), '生年月日'), 住所: orBlank(person.address, '住所'), 所在地: orBlank(person.address, '所在地'),
    };
    return render(person.kind === 'corporation' ? 'give-corp' : heir ? 'give-heir' : 'give-other', values);
  };

  /** 「長男Aに金10,000,000円を」の文と、残額の文。相続人と相続人以外は言葉が違うので文を分ける */
  const amountText = (item: Disposition): string => {
    const amounts = activeShares(item).filter((share) => share.amount !== null);
    return [true, false].flatMap((heir) => {
      const group = amounts.filter((share) => persons.has(share.personId) && heirIds.has(share.personId) === heir);
      return group.length === 0 ? [] : [render('give-amount', {
        受取人と金額: group.map((share) => `${recipientLabel({ person: persons.get(share.personId)!, heir })}に金${share.amount ? share.amount.toLocaleString('ja-JP') : blank('金額')}円`).join('、'),
        渡す言葉: heir ? '相続させる' : '遺贈する',
      })];
    }).join('') + renderByWord(recipientsOf(ratioShares(item), heirIds), 'give-amount-rest', {});
  };

  for (const section of ['realEstate', 'financial', 'other'] satisfies AssetSection[]) {
    const groups = new Map<string, Disposition[]>();
    for (const item of placed) {
      if (item.mode !== 'individual' || ASSET_TYPES[assets.get(item.assetIds[0])!.type].section !== section) continue;
      // 代償金・負担が付くものは、どの財産の負担か分かるように単独の条にする。金額の指定も、どの預貯金からの金額か分かるように分ける
      const group = item.obligations.length > 0 || hasAmounts(item) ? item.id : signature(item);
      groups.set(group, [...(groups.get(group) ?? []), item]);
    }
    for (const items of groups.values()) {
      const assetIds = items.flatMap((item) => item.assetIds);
      const key = `give:${assetIds[0]}`;
      const list = recipientsOf(activeShares(items[0]), heirIds);
      items.forEach((item) => clauseOf.set(item.id, key));
      push(key, section, () => hasAmounts(items[0]) ? amountText(items[0]) : giveText(list), { items: assetIds.map(itemOf), assetIds, nonHeirNames: outsiders(list) });
    }
  }

  for (const item of placed.filter((entry) => entry.mode === 'liquidate')) {
    const key = `liquidate:${item.assetIds[0]}`;
    const list = recipientsOf(activeShares(item), heirIds);
    clauseOf.set(item.id, key);
    push(key, 'liquidate', () => renderByWord(list, 'liquidate', {}), { items: item.assetIds.map(itemOf), assetIds: item.assetIds, nonHeirNames: outsiders(list) });
  }

  const whole = body.dispositions.find((item) => isWhole(item) && activeShares(item).length > 0);
  if (whole) {
    const list = recipientsOf(activeShares(whole), heirIds);
    // 前に財産の条が無ければ「前条までに定めた財産を除く」と書けない
    const isResidue = whole.mode === 'residue' && drafts.some((draft) => draft.assetIds.length > 0);
    clauseOf.set(whole.id, 'whole');
    push('whole', 'whole', () => isResidue ? renderByWord(list, 'residue', {}) : renderByWord(list, list.length > 1 ? 'ratio' : 'all', {}, '包括して遺贈する'), { nonHeirNames: outsiders(list) });
  }

  const labelOf = (personId: string | null, label: string): string => {
    const person = personId ? persons.get(personId) : undefined;
    return person ? labelInText(person) : blank(label);
  };
  const written = [...placed, ...(whole ? [whole] : [])];
  for (const item of written) {
    for (const entry of item.obligations) {
      push(`obligation:${entry.id}`, 'obligation', (numberOf) => entry.kind === 'compensation'
        ? render('compensation', {
          払う人: labelOf(entry.payerId, '払う人'), 相手: labelOf(entry.payeeId, '相手'), 条: numberOf([clauseOf.get(item.id)!]),
          金額: entry.amount === null ? blank('金額') : entry.amount.toLocaleString('ja-JP'),
          期間: entry.months === null ? blank('期間') : `${entry.months}か月`,
        })
        : render('burden', { 払う人: labelOf(entry.payerId, '負担する人'), 条: numberOf([clauseOf.get(item.id)!]), 負担の内容: orBlank(entry.content.trim().replace(/。+$/, ''), '負担の内容') }));
    }
  }

  // 予備の受取人は、先の人ごとに1条。同じ人でも送り先が違えば条を分ける
  const fallbackGroups = new Map<string, { share: Share; keys: string[]; heir: boolean }>();
  for (const item of written) {
    for (const share of activeShares(item)) {
      if (share.fallback.kind === 'none' || (share.fallback.kind === 'persons' && !share.fallback.persons.some((entry) => entry.n > 0))) continue;
      const group = JSON.stringify([share.personId, share.fallback.kind, share.fallback.kind === 'persons' ? share.fallback.persons : []]);
      const existing = fallbackGroups.get(group);
      const key = clauseOf.get(item.id)!;
      if (!existing) fallbackGroups.set(group, { share, keys: [key], heir: heirIds.has(share.personId) });
      else if (!existing.keys.includes(key)) existing.keys.push(key);
    }
  }
  for (const { share, keys, heir } of fallbackGroups.values()) {
    const person = persons.get(share.personId);
    if (!person) continue;
    // 先の人が亡くなった前提で、推定相続人を判定し直す
    const heirsThen = new Set(determineHeirs(body, new Set([person.id]), { ignoreRenunciation: true }).heirs.map((entry) => entry.personId));
    const values = (numberOf: (list: string[]) => string): Values => ({ 氏名: labelInText(person), 条: numberOf(keys), 元の渡す言葉: heir ? '相続させる' : '遺贈する' });
    if (share.fallback.kind === 'children') {
      const children = childrenOf(body, person.id);
      const inherit = children.length > 0
        ? children.every((child) => heirsThen.has(child.id))
        : heir && ['child', 'descendant', 'sibling'].includes(person.relation ?? '');
      push(`fallback:${person.id}:${keys[0]}`, 'fallback', (numberOf) => render('fallback-children', { ...values(numberOf), 渡す言葉: inherit ? '相続させる' : '遺贈する' }),
        { nonHeirNames: inherit ? [] : children.map((child) => nameInText(child.name)) });
    } else {
      const list = recipientsOf(share.fallback.persons, heirsThen);
      push(`fallback:${person.id}:${keys[0]}`, 'fallback', (numberOf) => renderByWord(list, 'fallback', values(numberOf)), { nonHeirNames: outsiders(list) });
    }
  }

  const debtors = recipientsOf(body.provisions.debts.shares, heirIds);
  if (debtors.length > 0) {
    push('debts', 'debts', () => render('debts', {
      負担する人が: debtors.length === 1 && equals(debtors[0].share, ONE) ? `${labelInText(debtors[0].person)}が`
        : `${debtors.map((entry) => `${labelInText(entry.person)}が${fractionInWords(entry.share)}`).join('、')}の割合で`,
    }));
  }

  const ritesPerson = body.provisions.rites.personId ? persons.get(body.provisions.rites.personId) : undefined;
  if (ritesPerson) push('rites', 'rites', () => render('rites', { 続柄: ritesPerson.relationLabel, 氏名: nameInText(ritesPerson.name) }));

  const { primary, next, power, fee } = body.provisions.executor;
  if (primary) {
    const first = resolveActor(body, primary);
    push('executor', 'executor', () => render('executor', { 執行者: identified(first, first.label) }));
    if (next) {
      const second = resolveActor(body, next);
      push('executor-next', 'executor', () => render('executor-next', { 氏名: first.label, 執行者: identified(second, second.label) }));
    }
    if (power) push('executor-power', 'executor', () => render('executor-power', {}));
    if (fee.trim()) push('executor-fee', 'executor', () => render('executor-fee', { 報酬: fee.trim().replace(/。+$/, '') }));
  }

  const message = body.provisions.message.text.trim();
  if (message) push('message', 'message', () => message, { numbered: false });

  // 条番号は最後に振る
  const numbers = new Map<string, number>();
  drafts.filter((draft) => draft.numbered).forEach((draft, index) => numbers.set(draft.key, index + 1));
  const numberOf = (keys: string[]) => joinNumbers(keys.map((key) => numbers.get(key)!).sort((a, b) => a - b));
  const overrides = new Map(body.overrides.map((entry) => [entry.key, entry]));
  const clauses = drafts.map(({ write, numbered, ...draft }): ComposedClause => {
    const before = new Set(used);
    used.clear();
    const generated = write(numberOf);
    const templateIds = [...used];
    before.forEach((id) => used.add(id));
    const override = draft.key === 'message' ? undefined : overrides.get(draft.key);
    return {
      ...draft, number: numbered ? numbers.get(draft.key)! : null, generated, templateIds,
      text: override?.text ?? generated, overridden: override !== undefined, stale: override !== undefined && override.source !== generated,
    };
  });
  const keys = new Set(clauses.map((clause) => clause.key));
  return {
    clauses,
    orphans: body.overrides.filter((entry) => !keys.has(entry.key)),
    inventory,
    usedTemplates: [...used].map((id) => {
      const template = templateById.get(id);
      return { id, version: template?.version ?? 0, confirmed: Boolean(template?.confirmedBy && template.confirmedTitle && template.confirmedOn) };
    }),
  };
}

export interface ResolvedActor extends Identity { label: string; occupation: string; bankrupt: boolean; person: Person | null }
/** 執行者の欄を、案件の人か手書きの人かによらず同じ形にする */
export function resolveActor(body: Pick<CaseBody, 'persons'>, actor: Actor): ResolvedActor {
  const person = actor.personId ? body.persons.find((entry) => entry.id === actor.personId) ?? null : null;
  const source = person ? { ...identityOf(person), occupation: person.occupation } : actor;
  return {
    name: source.name, birthDate: source.birthDate, address: source.address, occupation: source.occupation, isCorporation: source.isCorporation,
    label: person ? labelInText(person) : nameInText(actor.name), bankrupt: actor.bankrupt, person,
  };
}
