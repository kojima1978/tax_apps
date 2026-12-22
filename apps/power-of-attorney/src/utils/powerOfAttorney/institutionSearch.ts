import type { Institution, InstitutionType } from '../../constants/financialProcedures.js';

/** 正式名と普段の略称を同じ字にそろえる（長い名前から順に置き換える） */
const SHORT_NAMES: [RegExp, string][] = [
  [/信用農業協同組合連合会/g, '信連'],
  [/農業協同組合/g, '農協'],
  [/信用金庫/g, '信金'],
  [/信用組合/g, '信組'],
  [/労働金庫/g, '労金'],
  [/地方銀行/g, '地銀'],
];
/** 名前にも業態にも出てこない呼び名 */
const KIND_ALIASES: Partial<Record<InstitutionType, string>> = {
  JAバンク: '農協',
  労働金庫: 'ろうきん',
  ゆうちょ銀行: '郵貯 郵便局',
};

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s/g, '').replaceAll('證', '証');
const shorten = (value: string) => SHORT_NAMES.reduce((text, [long, short]) => text.replace(long, short), value);

/** 名前・旧名・業態から探す。略称（信金・信組・農協など）でも当たり、空白で区切ると全部を含むものに絞る */
export function matchesInstitution(item: Pick<Institution, 'name' | 'aliases' | 'kind'>, query: string): boolean {
  const full = [item.name, item.aliases, item.kind, KIND_ALIASES[item.kind] ?? ''].map(normalize).join('\n');
  const text = `${full}\n${shorten(full)}`;
  return query.split(/\s+/).map(normalize).every((word) => text.includes(word) || text.includes(shorten(word)));
}
