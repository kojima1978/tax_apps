import { activeShares, addsUpToOne, amountProblem, amountTotal, dispositionOfAsset, hasAmounts, isWhole, portionOf, portionsOf, ratioShares, wholeDisposition } from './allocation';
import { assetTitle, missingFields } from './asset-types';
import { composeWill, nameInText, resolveActor, type Composition } from './compose';
import type { ClauseTemplate } from './clause-templates';
import { ageOn } from './dates';
import { compare, floorYen, isZero, mul, frac, type Fraction } from './fraction';
import type { HeirResult } from './heirs';
import { shortages, type ReserveResult } from './reserve';
import { EXPERT_TOPICS, type CaseBody, type Person } from './schema';

/** 確認一覧（SPEC 6章）。保存せず毎回作る。 */

export const LEVELS = { fix: '直す', consult: '相談する', expert: '専門家に確認' } as const;
export type CheckLevel = keyof typeof LEVELS;
export type CaseTab = 'family' | 'assets' | 'proposal' | 'worksheet' | 'allocation' | 'check' | 'draft';

export interface CheckItem {
  id: string;
  level: CheckLevel;
  title: string;
  detail: string;
  /** 直す画面と、その中の欄の id */
  tab: CaseTab;
  anchor: string;
}

/** 同じ見出しの確認を1つにまとめる（並びは最初に出た順） */
export function groupByTitle(items: CheckItem[]): CheckItem[][] {
  const groups = new Map<string, CheckItem[]>();
  for (const item of items) groups.set(item.title, [...(groups.get(item.title) ?? []), item]);
  return [...groups.values()];
}

interface CheckInput {
  body: CaseBody;
  heirs: HeirResult;
  reserve: ReserveResult;
  templates: ClauseTemplate[];
  today: string;
  composition?: Composition;
}

const REAL_ESTATE = new Set(['land', 'farmland', 'building', 'condominium', 'leasehold']);
/** 自由文に出てきたら、定型文で済ませず専門家へ回す言葉 */
const EXPERT_WORDS = /認知|廃除|後見人|信託|財団|持戻|停止条件|解除条件|著作権|特許|鉱業権|温泉権|船舶|国籍|海外|外国/;

/** 「相続させる」が、相続人でない人に使われている文（条の番号か名前）を探す */
export function findMisusedWords(composition: Composition): string[] {
  return composition.clauses
    .filter((clause) => clause.section !== 'message' && clause.nonHeirNames.length > 0)
    .filter((clause) => clause.text.split('。').some((sentence) => {
      // 予備の条の「…に相続させるとした財産を」は、先の人についての言葉なので除く
      const target = sentence.replace(/相続させるとした財産/g, '');
      return target.includes('相続させる') && (clause.nonHeirNames.some((name) => target.includes(name))
        // 1人だけの条で、手直しにより氏名を消してしまった場合も拾う
        || clause.nonHeirNames.length > 0 && clause.section !== 'fallback' && !target.includes('割合で') && clause.generated.includes('遺贈する') && !clause.generated.includes('相続させる'));
    }))
    .map((clause) => clause.number === null ? '前文' : `第${clause.number}条`);
}

export function buildChecks({ body, heirs, reserve, templates, today, composition = composeWill(body, templates, 'notarial') }: CheckInput): CheckItem[] {
  const items: CheckItem[] = [];
  const add = (level: CheckLevel, id: string, title: string, detail: string, tab: CaseTab, anchor: string) => items.push({ level, id, title, detail, tab, anchor });
  const persons = new Map(body.persons.map((person) => [person.id, person]));
  const assets = new Map(body.assets.map((asset) => [asset.id, asset]));
  const name = (personId: string | null) => {
    const person = personId ? persons.get(personId) : undefined;
    return person ? `${person.relationLabel}${nameInText(person.name)}` : '（未選択）';
  };
  const yen = (value: Fraction) => `${floorYen(value).toLocaleString('ja-JP')}円`;
  const heirMap = new Map(heirs.heirs.map((heir) => [heir.personId, heir]));
  const whole = wholeDisposition(body);
  const wholeActive = activeShares(whole).length > 0;
  const placed = body.dispositions.filter((item) => activeShares(item).length > 0 && (isWhole(item) || item.assetIds.length > 0));
  const nameOfItem = (item: CaseBody['dispositions'][number]) => isWhole(item) ? (item.mode === 'residue' ? '残り全部' : '全財産') : item.assetIds.map((id) => assetTitle(assets.get(id)!)).join('、');
  const anchorOf = (item: CaseBody['dispositions'][number]) => isWhole(item) ? 'whole' : `row-${item.assetIds[0]}`;

  // ── 直す ──
  if (body.testator.name.trim() === '') add('fix', 'testator-name', '遺言者の氏名', '遺言者の氏名が空です。', 'family', 'testator');
  if (heirs.status === 'manual' && heirs.heirs.length === 0 && !heirs.manualReasons.includes('相続人が1人もいない')) {
    add('fix', 'manual-heirs', '相続人の割合', `「${heirs.manualReasons.join('」「')}」のため自動で判定できません。法定相続分と遺留分を手で入れてください。`, 'family', 'manual');
  }
  heirs.notes.forEach((note, index) => add('fix', `heir-note-${index}`, '家族関係の入力', `${note}。`, 'family', 'relatives'));
  if (body.persons.some((person) => person.renounced)) add('consult', 'renunciation-assumed', '相続放棄を想定した試算', '相続開始後に相続放棄が成立した場合の割合です。遺言文案や財産の分け方を専門家に確認してください。', 'family', 'manual');
  for (const person of body.persons.filter((entry) => entry.name.trim() === '')) add('fix', `name-${person.id}`, '氏名が空', `${person.relationLabel || '家族・渡す相手'}の氏名が空です。`, 'family', `person-${person.id}`);

  for (const item of placed) {
    const amountTrouble = amountProblem(item, assets.get(item.assetIds[0])?.value ?? null);
    if (amountTrouble) add('fix', `amount-${item.id}`, '預貯金の金額での分け方', `${nameOfItem(item)}は、${amountTrouble}ため、分けられません。`, 'allocation', anchorOf(item));
    // 金額の指定があるときは「残り」を受け取る人の割合だけを見る。残りの人がいないことは上で知らせている
    const ratios = ratioShares(item);
    if (ratios.length > 0 && !addsUpToOne(ratios)) add('fix', `sum-${item.id}`, '割合の合計', `${nameOfItem(item)}の割合の合計が1になっていません。`, 'allocation', anchorOf(item));
    for (const share of activeShares(item)) {
      const person = persons.get(share.personId);
      const active = share.fallback.persons.filter((entry) => entry.n > 0);
      if (share.fallback.kind === 'persons' && (active.length === 0 || !addsUpToOne(active))) {
        add('fix', `fallback-sum-${item.id}-${share.personId}`, '予備の受取人の割合', `${nameOfItem(item)}で${name(share.personId)}が先に亡くなったときの割合の合計が1になっていません。`, 'allocation', anchorOf(item));
      }
      if (active.some((entry) => entry.personId === share.personId)) add('fix', `fallback-self-${item.id}-${share.personId}`, '予備の受取人', `${name(share.personId)}の予備が、本人になっています。`, 'allocation', anchorOf(item));
      if (person?.deceased) add('fix', `dead-${item.id}-${share.personId}`, '受け取る人が亡くなっている', `${nameOfItem(item)}を渡す${name(share.personId)}は、すでに亡くなっています。`, 'allocation', anchorOf(item));
    }
  }
  if (whole && !wholeActive) add('fix', 'whole-empty', '受け取る人', '「残り全部」「全財産」「割合」を受け取る人が決まっていません。', 'allocation', 'whole');
  if (!wholeActive) {
    for (const asset of body.assets) {
      if (activeShares(dispositionOfAsset(body, asset.id)).length === 0) add('fix', `nobody-${asset.id}`, '渡す人がいない財産', `${assetTitle(asset)}を渡す人が決まっておらず、「残り全部」の定めもありません。`, 'allocation', `row-${asset.id}`);
    }
  }
  for (const where of findMisusedWords(composition)) {
    const clause = composition.clauses.find((entry) => (entry.number === null ? '前文' : `第${entry.number}条`) === where);
    add('fix', `word-${where}`, '相続人以外への「相続させる」', `${where}で、相続人でない人に「相続させる」を使っています。「遺贈する」に直してください。`, 'draft', clause ? `clause-${clause.key}` : 'clauses');
  }

  const residence = body.provisions.residence;
  if (residence.enabled) {
    const holder = residence.personId ? persons.get(residence.personId) : undefined;
    if (!holder || holder.relation !== 'spouse' || holder.deceased) add('fix', 'residence-person', '配偶者居住権の相手', '配偶者居住権を取得できるのは、存命の配偶者だけです。', 'allocation', 'residence');
    if (residence.sharedWithOthers) add('fix', 'residence-shared', '配偶者居住権の建物', '遺言者と配偶者以外の人が共有する建物には、配偶者居住権を設定できません（民法1028条1項ただし書）。', 'allocation', 'residence');
    if (!residence.buildingAssetId) add('fix', 'residence-building', '配偶者居住権の建物', '建物が選ばれていません。', 'allocation', 'residence');
    if (residence.term === 'years' && residence.years === null) add('fix', 'residence-years', '配偶者居住権の存続期間', '年数が空です。', 'allocation', 'residence');
    for (const [assetId, value] of [[residence.buildingAssetId, residence.buildingValue], [residence.landAssetId, residence.landValue]] as const) {
      const asset = assetId ? assets.get(assetId) : undefined;
      if (asset && asset.value !== null && value !== null && value > asset.value) add('fix', `residence-value-${asset.id}`, '配偶者居住権の評価額', `${assetTitle(asset)}の評価額を超えています。`, 'allocation', 'residence');
    }
  }

  for (const asset of body.assets) {
    const missing = missingFields(asset);
    if (missing.length > 0) add('fix', `missing-${asset.id}`, '特定に要る項目', `${assetTitle(asset)}の${missing.map((field) => field.label).join('・')}が空です。`, 'assets', `asset-${asset.id}`);
  }
  for (const item of placed) {
    for (const entry of item.obligations) {
      const lacking = [entry.payerId === null && '払う人・負担する人', entry.kind === 'compensation' && entry.payeeId === null && '相手', entry.kind === 'compensation' && entry.amount === null && '金額',
        entry.kind === 'compensation' && entry.months === null && '期限', entry.kind === 'burden' && entry.content.trim() === '' && '負担の内容'].filter(Boolean);
      if (lacking.length > 0) add('fix', `obligation-${entry.id}`, '代償金・負担', `${nameOfItem(item)}に付けた${entry.kind === 'compensation' ? '代償金' : '負担'}の${lacking.join('・')}が空です。`, 'allocation', anchorOf(item));
      else if (entry.payerId && !activeShares(item).some((share) => share.personId === entry.payerId)) add('fix', `obligation-payer-${entry.id}`, '代償金・負担', `${name(entry.payerId)}は${nameOfItem(item)}を受け取らないため、負担を付けられません。`, 'allocation', anchorOf(item));
    }
  }
  const debtShares = body.provisions.debts.shares.filter((share) => share.n > 0);
  if (debtShares.length > 0 && !addsUpToOne(debtShares)) add('fix', 'debt-sum', '債務を負担する割合', '割合の合計が1になっていません。', 'allocation', 'debts');
  const revocation = body.provisions.revocation;
  if (revocation.status === 'exists' && revocation.scope === 'one' && (!revocation.date || !revocation.office.trim() || !revocation.number.trim())) {
    add('fix', 'revocation-detail', '撤回する遺言', '作成日・公証役場・証書番号のどれかが空です。', 'allocation', 'revocation');
  }

  const planned = body.plannedDate || today;
  const testatorAge = ageOn(body.testator.birthDate, planned);
  if (testatorAge !== null && testatorAge < 15) add('fix', 'testator-age', '遺言者の年齢', '作成予定日に15歳未満です。遺言はできません（民法961条）。', 'family', 'testator');

  const { primary, next } = body.provisions.executor;
  for (const [key, actor] of [['primary', primary], ['next', next]] as const) {
    if (!actor) continue;
    const resolved = resolveActor(body, actor);
    const age = resolved.isCorporation ? null : ageOn(resolved.birthDate, planned);
    if (resolved.name.trim() === '') add('fix', `executor-${key}-name`, '遺言執行者', `${key === 'next' ? '予備の' : ''}遺言執行者の氏名が空です。`, 'allocation', 'executor');
    if ((age !== null && age < 18) || resolved.bankrupt) add('fix', `executor-${key}`, '遺言執行者になれない人', `${resolved.label}は${resolved.bankrupt ? '破産者' : '未成年者'}のため、遺言執行者になれません（民法1009条）。`, 'allocation', 'executor');
    if (resolved.person?.deceased) add('fix', `executor-${key}-dead`, '遺言執行者', `${resolved.label}は、すでに亡くなっています。`, 'allocation', 'executor');
  }

  // ── 相談する ──
  if (reserve.blockers.length > 0) {
    if (body.assets.length > 0) add('consult', 'reserve-blocked', '遺留分を計算できない', `${reserve.blockers.join('、')}、不足額を出していません。`, 'check', 'reserve');
  } else {
    for (const row of shortages(reserve)) add('consult', `reserve-${row.personId}`, '遺留分の不足', `${name(row.personId)}の遺留分が${yen(row.shortage)}足りません。請求されたときに払う金銭を用意できるか、相談してください。`, 'check', 'reserve');
  }
  for (const asset of body.assets.filter((entry) => entry.value === null)) add('consult', `unvalued-${asset.id}`, '未評価の財産', `${assetTitle(asset)}の評価額が空です。`, 'assets', `asset-${asset.id}`);

  for (const item of placed.filter(hasAmounts)) {
    const total = amountTotal(item);
    if (total > 0) add('consult', `amount-short-${item.id}`, '預貯金の残高が足りないとき', `${nameOfItem(item)}は、亡くなったときの残高が${total.toLocaleString('ja-JP')}円より少ないと、決めた金額どおりに渡せません。足りないときにどう分けるかを相談してください。`, 'allocation', anchorOf(item));
  }

  const sameGeneration = (person: Person): boolean => {
    if (person.kind === 'corporation') return false;
    if (person.relation && ['spouse', 'sibling', 'parent', 'grandparent'].includes(person.relation)) return true;
    if (!person.birthDate || !body.testator.birthDate) return false;
    return Number(person.birthDate.slice(0, 4)) - Number(body.testator.birthDate.slice(0, 4)) <= 15;
  };
  for (const item of placed) {
    const individuals = activeShares(item).filter((share) => persons.get(share.personId)?.kind !== 'corporation');
    const without = individuals.filter((share) => share.fallback.kind === 'none');
    if (without.length > 0) add('consult', `fallback-${item.id}`, '予備の受取人がない', `${nameOfItem(item)}は、${without.map((share) => name(share.personId)).join('・')}が先に亡くなると、原則としてその分の定めが効力を失います（その人の子には引き継がれません）。`, 'allocation', anchorOf(item));
    for (const share of individuals) {
      if (share.fallback.kind === 'children' && !body.persons.some((person) => person.parentPersonId === share.personId)) add('consult', `fallback-nochild-${item.id}-${share.personId}`, '予備の受取人', `${name(share.personId)}の子が登録されていません。子がいるか確かめてください。`, 'allocation', anchorOf(item));
      const spare = share.fallback.persons.filter((entry) => entry.n > 0).flatMap((entry) => persons.get(entry.personId) ?? []);
      if (share.fallback.kind === 'persons' && spare.length > 0 && spare.every(sameGeneration)) add('consult', `fallback-age-${item.id}-${share.personId}`, '予備の受取人が同世代', `${nameOfItem(item)}の予備が、遺言者と年齢の近い人だけです。`, 'allocation', anchorOf(item));
    }
  }

  const recipients = new Set(placed.flatMap((item) => activeShares(item).map((share) => share.personId)));
  if (!primary) {
    const needs = placed.some((item) => item.mode === 'liquidate');
    add(needs ? 'fix' : 'consult', 'no-executor', '遺言執行者がいない', needs ? '売って分ける定めがあるため、売却する遺言執行者を決めてください。' : '遺言執行者を決めておくと、名義変更や解約を1人で進められます。', 'allocation', 'executor');
  } else if (primary.personId && recipients.has(primary.personId) && !next) {
    add('consult', 'executor-alone', '遺言執行者の予備がない', `${name(primary.personId)}は財産を受け取る人でもあります。先に亡くなったときの予備を考えてください。`, 'allocation', 'executor');
  }

  for (const asset of body.assets) {
    const item = dispositionOfAsset(body, asset.id) ?? (whole?.mode === 'liquidate' ? undefined : whole);
    const shares = activeShares(item);
    const target = item && isWhole(item) ? 'whole' : `row-${asset.id}`;
    const heirsOnly = shares.every((share) => heirMap.has(share.personId));
    if (REAL_ESTATE.has(asset.type)) {
      if (shares.length > 1 && item?.mode !== 'liquidate') add('consult', `co-own-${asset.id}`, '共有になる不動産', `${assetTitle(asset)}は共有になります。後で売却・建替えをするときに、全員または過半数の同意が要ります。`, 'allocation', target);
      const over = item?.mode === 'liquidate' ? [] : shares.filter((share) => {
        const heir = heirMap.get(share.personId);
        return heir !== undefined && compare(portionOf(share), heir.share) > 0;
      });
      if (over.length > 0) add('consult', `register-${asset.id}`, '法定相続分を超える不動産', `${assetTitle(asset)}は、${over.map((share) => name(share.personId)).join('・')}が法定相続分を超えて取得します。超える分は、登記をしないと第三者に主張できません（民法899条の2）。`, 'allocation', target);
      if (!heirsOnly && asset.type === 'farmland') add('consult', `farmland-${asset.id}`, '農地を相続人以外へ', `${assetTitle(asset)}を相続人以外へ個別に渡すには、農地法の許可が要ります。`, 'allocation', target);
      if (!heirsOnly && asset.type === 'leasehold') add('consult', `leasehold-${asset.id}`, '借地権を相続人以外へ', `${assetTitle(asset)}を相続人以外へ渡すには、地主の承諾が要ります。`, 'allocation', target);
    }
    if (asset.type === 'unlistedShares' && shares.length > 1 && item?.mode !== 'liquidate') add('consult', `shares-${asset.id}`, '共有になる非上場株式', `${assetTitle(asset)}は共有になります。議決権を使う人を決める必要があります。株数で分けられるか考えてください。`, 'allocation', target);
    if (asset.type === 'other') add('expert', `other-asset-${asset.id}`, 'その他の財産', `${assetTitle(asset)}は、書き方と渡し方を専門家に確かめてください。`, 'assets', `asset-${asset.id}`);
  }
  if (body.assets.length > 0 && !wholeActive) add('consult', 'no-residue', '「残り全部」がない', '作成のあとで増えた財産や、書き漏れた財産を渡す人が決まりません。「残り全部」を置くことを考えてください。', 'allocation', 'whole');

  // 代償金: 払う人ごとに、受け取る預貯金と比べる
  const payers = new Map<string, number>();
  for (const entry of placed.flatMap((item) => item.obligations)) {
    if (entry.kind === 'compensation' && entry.payerId && entry.amount) payers.set(entry.payerId, (payers.get(entry.payerId) ?? 0) + entry.amount);
  }
  payers.forEach((amount, payerId) => {
    const cash = body.assets.filter((asset) => asset.type === 'deposit').reduce((total, asset) => {
      const mine = portionsOf(dispositionOfAsset(body, asset.id) ?? whole, asset.value)?.find((entry) => entry.share.personId === payerId);
      return total + (mine ? floorYen(mul(frac(asset.value ?? 0), mine.portion)) : 0);
    }, 0);
    if (amount > cash) add('consult', `compensation-${payerId}`, '代償金を払えるか', `${name(payerId)}が払う代償金${amount.toLocaleString('ja-JP')}円は、受け取る預貯金${cash.toLocaleString('ja-JP')}円より多い額です。`, 'allocation', anchorOf(placed.find((item) => item.obligations.some((entry) => entry.kind === 'compensation' && entry.payerId === payerId))!));
  });

  if (revocation.status === 'unknown') add('consult', 'revocation', '前の遺言', '前に作った遺言があるか、聞き取っていません。', 'allocation', 'revocation');
  if (!body.capacityReviewed) add('consult', 'capacity', '判断能力', '医師の診断書や面談の記録が要るか、検討してください。', 'family', 'capacity');
  if (!isZero(reserve.debtTotal) && reserve.debtRule === 'legal') add('consult', 'debts', '債務を負担する人', '債務を負担する人が決まっていません。法定相続分で引き継ぐものとして計算しています。', 'allocation', 'debts');

  // ── 専門家に確認 ──
  if (heirs.status === 'manual') add('expert', 'heirs', '相続人の判定', `「${heirs.manualReasons.join('」「')}」のため、相続人と割合を専門家に確かめてください。`, 'family', 'manual');
  for (const topic of body.expertTopics) add('expert', `topic-${topic}`, EXPERT_TOPICS[topic], 'このアプリの定型文では扱いません。文面を専門家に依頼してください。', 'allocation', 'expert');
  const freeTexts = [['付言事項', body.provisions.message.text, 'message'], ...body.dispositions.flatMap((item) => item.obligations.map((entry) => ['負担の内容', entry.content, anchorOf(item)]))];
  freeTexts.forEach(([label, value, anchor], index) => {
    const word = EXPERT_WORDS.exec(value)?.[0];
    if (word) add('expert', `free-${index}`, `${label}の「${word}」`, '定型文では扱わない事項が書かれています。専門家に確かめてください。', 'allocation', anchor);
  });
  return items;
}

export const countByLevel = (items: CheckItem[], level: CheckLevel): number => items.filter((item) => item.level === level).length;
