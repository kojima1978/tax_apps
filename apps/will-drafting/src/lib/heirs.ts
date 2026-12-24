import { add, compare, div, equals, frac, mul, ONE, sum, ZERO, type Fraction } from './fraction';
import type { CaseBody, Person } from './schema';

/**
 * 相続人の判定（民法887〜890条）と、法定相続分・遺留分の割合（900条・901条・1042条）。
 * 「遺言者が今日亡くなった場合」で判定する。SPEC 4.2・4.3。
 */

export interface HeirShare {
  personId: string;
  share: Fraction;
  reserve: Fraction;
  /** 代襲しているとき、もともとの相続人 */
  representing: string | null;
}

export interface HeirResult {
  /** manual は自動で判定できず、手入力の割合を使うもの */
  status: 'ok' | 'manual';
  heirs: HeirShare[];
  /** manual になった理由 */
  manualReasons: string[];
  /** 判定はできるが、足りない情報があるもの */
  notes: string[];
}

type FamilyInput = Pick<CaseBody, 'persons' | 'special'>;

interface Leaf {
  personId: string;
  share: Fraction;
  representing: string | null;
}

export function determineHeirs(input: FamilyInput, assumedDead: ReadonlySet<string> = new Set()): HeirResult {
  const notes: string[] = [];
  const relatives = input.persons.filter((person) => person.kind === 'relative' && person.relation !== null);
  const isDead = (person: Person) => person.deceased || assumedDead.has(person.id);
  const canInherit = (person: Person) => !isDead(person) && !person.excluded;
  const label = (person: Person) => person.name || person.relationLabel || '氏名未入力の人';

  /** 親の養子縁組より前に生まれた子は、代襲できない（887条2項ただし書） */
  const representsThrough = (parent: Person, child: Person): boolean => {
    if (!parent.adopted) return true;
    if (!parent.adoptedOn || !child.birthDate) {
      notes.push(`${label(parent)}の養子縁組日と${label(child)}の生年月日がそろわないと、代襲するか判定できません`);
      return true;
    }
    return child.birthDate >= parent.adoptedOn;
  };

  /** 1つの株（子1人・兄弟姉妹1人）を、今いる相続人へ割る。誰もいなければ空 */
  const split = (person: Person, share: Fraction, root: string | null, childRelation: 'descendant' | 'nephew'): Leaf[] => {
    if (canInherit(person)) return [{ personId: person.id, share, representing: root }];
    const branches = relatives
      .filter((child) => child.relation === childRelation && child.parentPersonId === person.id)
      .filter((child) => representsThrough(person, child))
      .map((child) => ({
        child,
        // 甥・姪の子は代襲しない（889条2項は887条3項を準用しない）
        leaves: childRelation === 'nephew'
          ? canInherit(child) ? [{ personId: child.id, share: ONE, representing: person.id }] : []
          : split(child, ONE, root ?? person.id, 'descendant'),
      }))
      .filter((branch) => branch.leaves.length > 0);
    return branches.flatMap((branch) =>
      branch.leaves.map((leaf) => ({ ...leaf, share: mul(leaf.share, div(share, frac(branches.length))) })));
  };

  const spouse = relatives.find((person) => person.relation === 'spouse' && canInherit(person));
  const byWeight = (roots: Person[], weight: (person: Person) => number, relation: 'descendant' | 'nephew'): Leaf[] => {
    const lines = roots
      .map((person) => ({ weight: frac(weight(person)), leaves: split(person, ONE, null, relation) }))
      .filter((line) => line.leaves.length > 0);
    const total = sum(lines.map((line) => line.weight));
    return lines.flatMap((line) => line.leaves.map((leaf) => ({ ...leaf, share: mul(leaf.share, div(line.weight, total)) })));
  };

  const children = byWeight(relatives.filter((person) => person.relation === 'child'), () => 1, 'descendant');
  const nearestAscendants = (['parent', 'grandparent'] as const)
    .map((relation) => relatives.filter((person) => person.relation === relation && canInherit(person)))
    .find((list) => list.length > 0) ?? [];
  const ascendants: Leaf[] = nearestAscendants.map((person) => ({
    personId: person.id, share: frac(1, nearestAscendants.length), representing: null,
  }));
  const siblings = byWeight(
    relatives.filter((person) => person.relation === 'sibling'),
    (person) => (person.halfBlood ? 1 : 2),
    'nephew',
  );

  const [others, spouseShare, reserveTotal, othersReserve] =
    children.length > 0 ? [children, frac(1, 2), frac(1, 2), true] as const
      : ascendants.length > 0 ? [ascendants, frac(2, 3), spouse ? frac(1, 2) : frac(1, 3), true] as const
        : siblings.length > 0 ? [siblings, frac(3, 4), spouse ? frac(1, 2) : ZERO, false] as const
          : [[], ONE, frac(1, 2), false] as const;
  const othersShare = spouse ? frac(spouseShare.d - spouseShare.n, spouseShare.d) : ONE;

  const heirs: HeirShare[] = [];
  if (spouse) {
    heirs.push({
      personId: spouse.id,
      share: spouseShare,
      // 兄弟姉妹に遺留分は無いので、配偶者が全体の1/2を持つ（SPEC 4.3）
      reserve: othersReserve ? mul(reserveTotal, spouseShare) : reserveTotal,
      representing: null,
    });
  }
  for (const leaf of others) {
    const share = mul(leaf.share, othersShare);
    heirs.push({ ...leaf, share, reserve: othersReserve ? mul(reserveTotal, share) : ZERO });
  }

  for (const person of relatives) {
    if ((person.relation === 'descendant' || person.relation === 'nephew') && person.parentPersonId === null) {
      notes.push(`${label(person)}の「親にあたる人」が選ばれていません`);
    }
  }
  if (relatives.filter((person) => person.relation === 'spouse' && !isDead(person)).length > 1) {
    notes.push('存命の配偶者が2人以上います');
  }

  const manualReasons = [
    input.special.dual && '1人が2つの資格を持つ',
    input.special.fetus && '胎児がいる',
    input.special.simultaneous && '同時に死亡した人がいる',
    heirs.length === 0 && '相続人が1人もいない',
  ].filter((reason): reason is string => typeof reason === 'string');
  if (manualReasons.length === 0) return { status: 'ok', heirs, manualReasons, notes: [...new Set(notes)] };

  // 手入力の割合。先に亡くなった場合を試すとき（assumedDead）は、自動の判定で足りない人を補う
  const manual: HeirShare[] = input.persons
    .filter((person) => person.manualShare && person.manualShare.n > 0 && !isDead(person))
    .map((person) => ({
      personId: person.id,
      share: frac(person.manualShare!.n, person.manualShare!.d),
      reserve: person.manualReserve ? frac(person.manualReserve.n, person.manualReserve.d) : ZERO,
      representing: null,
    }));
  if (assumedDead.size > 0) {
    const known = new Set(manual.map((heir) => heir.personId));
    manual.push(...heirs.filter((heir) => !known.has(heir.personId)));
  } else if (manual.length > 0 && !equals(sum(manual.map((heir) => heir.share)), ONE)) {
    notes.push('手入力した法定相続分の合計が1になっていません');
  }
  return { status: 'manual', heirs: manual, manualReasons, notes: [...new Set(notes)] };
}

/** 判定した相続人が持つ割合の合計（検算用） */
export const totalShare = (heirs: HeirShare[]): Fraction => heirs.reduce((total, heir) => add(total, heir.share), ZERO);
export const hasReserve = (heir: HeirShare): boolean => compare(heir.reserve, ZERO) > 0;
