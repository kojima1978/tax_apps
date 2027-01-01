'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Plus, Table2 } from 'lucide-react';
import { MAX_PERSONS, PARENT_OF } from '@/src/lib/family-entry';
import { ageOn } from '@/src/lib/dates';
import { moveRow, personUses, removePerson, replaceById } from '@/src/lib/edit';
import { formatFraction } from '@/src/lib/fraction';
import { manualRepresentationOptions, manualShareNotice } from '@/src/lib/heirs';
import { emptyPerson, METHODS, RELATIONS, STATUSES, type CaseBody, type Person, type Relation } from '@/src/lib/schema';
import { AssigneePicker } from '@/src/shared/staff-directory/AssigneePicker';
import { useCase } from './case-context';
import { BulkFamilyModal } from './BulkFamilyModal';
import { FoldAll, FoldCard } from './FoldCard';
import { useOpenCards, type OpenCards } from './open-cards';
import { FAMILY_PRINT_LIMITS, familyDiagramPanels, layoutFamily, RENUNCIATION_NOTICE } from '@/src/lib/family-tree';
import { exportFileName } from '@/src/lib/export-filename';
import { FamilyDiagramPrint } from './prints/FamilyDiagramPrint';
import { printAs } from './print-as';
import { FamilyDiagram, familyDiagramLegend } from './FamilyDiagram';
import { CheckField, DateField, FractionField, optionsOf, Section, SelectField, TextField } from './fields';
import { newId } from '@/src/lib/new-id';

const SPECIAL: { key: keyof CaseBody['special']; label: string }[] = [
  { key: 'dual', label: '二重の相続資格がある（孫を養子にしている など）' },
  { key: 'fetus', label: '胎児がいる' },
  { key: 'simultaneous', label: '同時に亡くなった人がいる' },
];

const anchorOf = (person: Person) => `person-${person.id}`;

export function FamilyTab() {
  const { body, heirs, today, checks, edit } = useCase();
  const cards = useOpenCards(body.persons.map(anchorOf), (anchor) => checks.some((item) => item.anchor === anchor && item.level === 'fix'));
  const [picking, setPicking] = useState(false);
  const [bulk, setBulk] = useState<'relatives' | 'others' | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [diagramView, setDiagramView] = useState<'all' | 'branches'>('all');
  const [diagramIndex, setDiagramIndex] = useState(0);
  useEffect(() => {
    if (window.location.hash === '#capacity') setAdminOpen(true);
  }, []);
  const { testator } = body;
  const notarial = body.method === 'notarial';
  const setTestator = (patch: Partial<CaseBody['testator']>) => edit((current) => ({ ...current, testator: { ...current.testator, ...patch } }));
  const add = (kind: Person['kind'], relation: Relation | null) => {
    if (body.persons.length >= MAX_PERSONS) return;
    const person = emptyPerson(newId(), kind, relation);
    edit((current) => ({ ...current, persons: [...current.persons, person] }));
    cards.openNew(anchorOf(person), true);
  };
  const relatives = body.persons.filter((person) => person.kind === 'relative');
  const others = body.persons.filter((person) => person.kind !== 'relative');
  const age = ageOn(testator.birthDate, today);
  const tree = useMemo(() => layoutFamily({ persons: body.persons }), [body.persons]);
  const diagramPanels = useMemo(() => familyDiagramPanels({ persons: body.persons }, FAMILY_PRINT_LIMITS.landscape), [body.persons]);
  // 親・本人・子の3世代までは、割合の表を図の右に並べられる。
  const sideBySide = tree.width <= 500;
  const panelIndex = Math.min(diagramIndex, diagramPanels.length - 1);
  const branchView = diagramView === 'branches' && diagramPanels.length > 1;

  return (
    <>
    <style>{'@page { size: A4 landscape; margin: 12mm 12mm 16mm; @bottom-center { content: counter(page) " / " counter(pages); font-size: 9pt; } }'}</style>
    <div className="no-print simple-workspace">
      <div className="asset-overview"><div><h1>家族関係を登録する</h1><p>ご本人とご家族の情報を、わかるところから入力してください。</p></div><div className="asset-total"><span>登録済みの親族</span><strong>{relatives.length}人</strong><a href="#manual" className="text-sm underline">相続人と割合を見る（{heirs.heirs.length}人）</a></div></div>
      <div className="grid gap-4">
      <div className="min-w-0">
        <Section id="testator" title="ご本人（遺言者）">
          <div className="family-inline-fields asset-inline-fields" style={{ gridTemplateColumns: notarial ? '1.15fr 1.15fr 1fr 1.7fr 1fr .8fr' : '1.15fr 1.15fr 1fr 1.7fr 1fr' }}>
            <TextField label="氏名" required name value={testator.name} onChange={(name) => setTestator({ name })} chars={14} max={100} />
            <TextField label="フリガナ" name value={testator.kana} onChange={(kana) => setTestator({ kana })} chars={14} max={100} />
            <CompactDate label={`生年月日${age === null ? '' : `（${age}歳）`}`} value={testator.birthDate} onChange={(birthDate) => setTestator({ birthDate })} />
            <TextField label="住所" value={testator.address} onChange={(address) => setTestator({ address })} chars={32} />
            <SelectField label="遺言書の方式" value={body.method} options={optionsOf(METHODS)} onChange={(method) => edit((current) => ({ ...current, method }))} />
            {notarial && <TextField label="職業" value={testator.occupation} onChange={(occupation) => setTestator({ occupation })} chars={10} max={60} />}
          </div>
          <details className="optional-details mt-3" open={adminOpen} onToggle={(event) => setAdminOpen(event.currentTarget.open)}>
            <summary>{notarial ? '本籍・案件の管理情報' : '職業・本籍・案件の管理情報'}</summary>
            <div className="flex flex-wrap items-end gap-3">
              {!notarial && <TextField label="職業" value={testator.occupation} onChange={(occupation) => setTestator({ occupation })} chars={10} max={60} />}
              <TextField label="本籍" value={testator.domicile} onChange={(domicile) => setTestator({ domicile })} chars={28} />
            <div><span className="label">担当者</span><button type="button" className="btn" onClick={() => setPicking(true)}>{body.staffName || '社員台帳から選ぶ'}</button></div>
            <SelectField label="状態" value={body.status} options={optionsOf(STATUSES)} onChange={(status) => edit((current) => ({ ...current, status }))} />
            <DateField label="作成予定日" value={body.plannedDate} onChange={(plannedDate) => edit((current) => ({ ...current, plannedDate }))} />
          </div>
          <div id="capacity" className="mt-2"><CheckField label="判断能力（診断書・面談の記録が要るか）を検討した" checked={body.capacityReviewed} onChange={(capacityReviewed) => edit((current) => ({ ...current, capacityReviewed }))} /></div>
          </details>
        </Section>

        <Section id="relatives" title="親族" action={<FoldAll cards={cards} count={body.persons.length} />}>
          <p className="hint mb-3">氏名は戸籍のとおりに入れます。亡くなった方も、その子が代わりに相続することがあるため入れてください。{notarial && ' 生年月日・住所・職業は、公証役場への関係者一覧に反映されます。'}</p>
          <div className="asset-add-row">
            {(['spouse', 'child'] as const).map((relation) => <button key={relation} type="button" className="btn btn-main" disabled={body.persons.length >= MAX_PERSONS} onClick={() => add('relative', relation)}><Plus size={17} aria-hidden />{RELATIONS[relation]}を追加</button>)}
            <button type="button" className="btn" disabled={relatives.length === 0 && body.persons.length >= MAX_PERSONS} onClick={() => setBulk('relatives')}><Table2 size={17} aria-hidden />親族をまとめて入力</button>
          </div>
          {relatives.map((person) => <PersonCard key={person.id} person={person} group={relatives} cards={cards} />)}
          <details className="optional-details mt-3"><summary>その他の親族を追加</summary><div className="asset-add-row mt-0">
            {(Object.keys(RELATIONS) as Relation[]).filter((relation) => relation !== 'spouse' && relation !== 'child').map((relation) => <button key={relation} type="button" className="btn btn-main" disabled={body.persons.length >= MAX_PERSONS} onClick={() => add('relative', relation)}><Plus size={17} aria-hidden />{RELATIONS[relation]}を追加</button>)}
          </div></details>
        </Section>

        <Section title="親族以外で財産を渡す相手">
          <div className="asset-add-row">
            <button type="button" className="btn btn-main" disabled={body.persons.length >= MAX_PERSONS} onClick={() => add('other', null)}><Plus size={17} aria-hidden />個人を追加</button>
            <button type="button" className="btn btn-main" disabled={body.persons.length >= MAX_PERSONS} onClick={() => add('corporation', null)}><Plus size={17} aria-hidden />法人・団体を追加</button>
            <button type="button" className="btn" disabled={others.length === 0 && body.persons.length >= MAX_PERSONS} onClick={() => setBulk('others')}><Table2 size={17} aria-hidden />まとめて入力</button>
          </div>
          {others.map((person) => <PersonCard key={person.id} person={person} group={others} cards={cards} />)}
        </Section>
      </div>

      <div className="min-w-0">
        <div className={`grid grid-cols-1 items-start gap-4 ${sideBySide ? 'min-[1000px]:grid-cols-[minmax(0,var(--diagram-width))_minmax(20rem,1fr)]' : ''}`} style={{ '--diagram-width': `${Math.max(tree.width + 48, 440)}px` } as CSSProperties}>
          <Section id="family-diagram" title="相続関係図" action={<button type="button" className="btn btn-small" onClick={() => printAs(exportFileName([body.testator.name, '相続関係図'], 'pdf'))}>相続関係図を印刷</button>}>
            {diagramPanels.length > 1 && <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="bulk-type-switch" role="group" aria-label="相続関係図の表示範囲">
                <button type="button" className="btn" aria-pressed={!branchView} onClick={() => setDiagramView('all')}>全体</button>
                <button type="button" className="btn" aria-pressed={branchView} onClick={() => { setDiagramView('branches'); setDiagramIndex(0); }}>枝ごとに表示</button>
              </div>
              {branchView && <div className="flex items-center gap-2"><button type="button" className="btn btn-small" disabled={panelIndex === 0} onClick={() => setDiagramIndex(panelIndex - 1)}>前へ</button><span className="hint">{panelIndex + 1} / {diagramPanels.length}</span><button type="button" className="btn btn-small" disabled={panelIndex === diagramPanels.length - 1} onClick={() => setDiagramIndex(panelIndex + 1)}>次へ</button></div>}
            </div>}
            <div className="family-diagram-scroll overflow-x-auto" role="region" aria-label="相続関係図の表示" tabIndex={0}><FamilyDiagram body={body} heirs={heirs} tree={branchView ? diagramPanels[panelIndex].tree : tree} maxWidth="none" /></div>
            <p className="hint mt-2">{familyDiagramLegend(body, heirs)}{branchView && '　同じ人が別の図にも登場します。'}{tree.width > 300 && <span className={sideBySide ? 'min-[700px]:hidden' : ''}>　図が枠からはみ出すときは、横にスクロールできます。</span>}</p>
          </Section>
          <Section id="manual" title="相続人と割合">
            {body.persons.some((person) => person.renounced) && <p className="notice mb-2">{RENUNCIATION_NOTICE}</p>}
            {heirs.status === 'manual' && <div className="notice mb-3">{manualShareNotice(heirs)} 相続人にチェックを入れ、確認した割合を入力してください。</div>}
            {heirs.notes.map((note) => <p key={note} className="notice mb-2">{note}</p>)}
            {heirs.status === 'manual'
              ? <ManualShares />
              : <table className="grid-table w-full"><thead><tr><th>相続人</th><th>法定相続分</th><th>遺留分</th></tr></thead>
                <tbody>{heirs.heirs.map((heir) => {
                  const person = body.persons.find((entry) => entry.id === heir.personId);
                  return <tr key={heir.personId}><td>{person?.relationLabel}　{person?.name || '氏名未入力'}{heir.representing && <span className="hint">（代襲）</span>}</td><td className="num">{formatFraction(heir.share)}</td><td className="num">{heir.reserve.n === 0n ? 'なし' : formatFraction(heir.reserve)}</td></tr>;
                })}{heirs.heirs.length === 0 && <tr><td colSpan={3} className="text-slate-500">相続人がまだいません</td></tr>}</tbody></table>}
            <details className="optional-details mt-3"><summary>特別な家族事情{SPECIAL.some(({ key }) => body.special[key]) && '（設定あり）'}</summary><div className="flex flex-col">{SPECIAL.map(({ key, label }) => <CheckField key={key} label={label} checked={body.special[key]} onChange={(checked) => edit((current) => ({ ...current, special: { ...current.special, [key]: checked } }))} />)}</div></details>
          </Section>
        </div>
      </div>
      </div>
      {bulk && <BulkFamilyModal relatives={bulk === 'relatives'} onClose={() => setBulk(null)} />}
      <AssigneePicker open={picking} onClose={() => setPicking(false)} subject={body.testator.name}
        current={body.staffId ? { staffId: Number(body.staffId), name: body.staffName } : null}
        onPick={(assignee) => edit((current) => ({ ...current, staffId: assignee ? String(assignee.staffId) : '', staffName: assignee?.name ?? '' }))} />
    </div>
    <div className="hidden print:block"><FamilyDiagramPrint panels={diagramPanels} /></div>
    </>
  );
}

function CompactDate({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="min-w-0"><span className="label">{label}</span><input type="date" className="input" aria-label={label} max="9999-12-31" value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

/** 自動で判定できない家族のとき。割合を入れた人だけが相続人になる */
function ManualShares() {
  const { body, edit } = useCase();
  const set = (id: string, patch: Partial<Person>) => edit((current) => ({ ...current, persons: replaceById(current.persons, id, patch) }));
  return (
    <table className="grid-table w-full"><thead><tr><th>相続人</th><th>法定相続分</th><th>遺留分</th></tr></thead>
      <tbody>{body.persons.filter((person) => person.kind === 'relative' && !person.deceased && !person.simultaneousDeath && !person.excluded && !person.renounced).map((person) => {
        const share = person.manualShare, reserve = person.manualReserve ?? { n: 0, d: 1 };
        const represented = manualRepresentationOptions(person, body.persons);
        return (
          <tr key={person.id}>
            <td><div className="flex flex-wrap items-center gap-2"><span className="hint">{person.relationLabel}</span><CheckField label={person.name || '氏名未入力'} checked={share !== null} onChange={(checked) => set(person.id, checked ? { manualShare: { n: 0, d: 1 }, manualReserve: { n: 0, d: 1 } } : { manualShare: null, manualReserve: null, manualRepresenting: null })} />{share && (represented.length > 0 || person.manualRepresenting) && <SelectField hideLabel label={`${person.name}の代襲の元の相続人`} value={person.manualRepresenting ?? ''} empty="代襲なし" options={represented.map((parent) => ({ value: parent.id, label: `${parent.name}の代襲` }))} onChange={(id) => set(person.id, { manualRepresenting: id || null })} />}</div></td>
            <td>{share && <FractionField label={`${person.name}の法定相続分`} {...share} onChange={(manualShare) => set(person.id, { manualShare })} />}</td>
            <td>{share && <FractionField label={`${person.name}の遺留分`} {...reserve} onChange={(manualReserve) => set(person.id, { manualReserve })} />}</td>
          </tr>
        );
      })}</tbody></table>
  );
}

function PersonCard({ person, group, cards }: { person: Person; group: Person[]; cards: OpenCards }) {
  const { body, today, edit, remove } = useCase();
  const [warning, setWarning] = useState('');
  const set = (patch: Partial<Person>) => edit((current) => ({ ...current, persons: replaceById(current.persons, person.id, patch) }));
  const { relation } = person;
  const parentRelations = relation ? PARENT_OF[relation] : undefined;
  const parents = body.persons.filter((entry) => entry.id !== person.id && entry.relation && parentRelations?.includes(entry.relation));
  const corporation = person.kind === 'corporation';
  const notarial = body.method === 'notarial';
  const age = person.deceased && person.deathDate === '' ? null : ageOn(person.birthDate, person.deceased ? person.deathDate : today);
  const kind = relation ? RELATIONS[relation] : corporation ? '法人・団体' : '個人';
  const title = [person.relationLabel, person.name || (corporation ? '名称未入力' : '氏名未入力')].filter(Boolean).join('　');
  const ageText = age === null ? '' : `${person.deceased ? '享年 ' : ''}${age}歳`;
  const move = (step: 1 | -1) => edit((current) => {
    // 同じ区分の中で入れ替える
    const relatives = current.persons.filter((entry) => entry.kind === 'relative');
    const others = current.persons.filter((entry) => entry.kind !== 'relative');
    return { ...current, persons: person.kind === 'relative' ? [...moveRow(relatives, person.id, step), ...others] : [...relatives, ...moveRow(others, person.id, step)] };
  });
  const removeThis = () => {
    const uses = personUses(body, person.id);
    setWarning(uses.length > 0 ? `${uses.join('・')}で使っているため消せません。先にそちらを外してください。` : '');
    if (uses.length === 0) remove(title, (current) => removePerson(current, person.id));
  };
  return (
    <FoldCard anchor={anchorOf(person)} cards={cards} kind={kind} title={title} first={group[0] === person} last={group.at(-1) === person} onMove={move} onRemove={removeThis}
      facts={[ageText, person.deceased && '亡くなっている', person.fetus && '胎児', person.simultaneousDeath && '同時死亡', person.dualQualification && '複数資格', person.adopted && '養子', person.otherParent && '前婚等', person.halfBlood && '父母の一方だけが同じ', person.excluded && '欠格・廃除', person.renounced && '相続放棄（想定）', person.address]}
      notice={warning && <p className="notice" role="alert">{warning}</p>}>
      <div className="family-inline-fields asset-inline-fields" style={{ gridTemplateColumns: corporation ? '.8fr 1.2fr 1.2fr 2fr' : notarial ? '.8fr 1.15fr 1.15fr 1fr 1.8fr .78fr .7fr' : '.8fr 1.2fr 1.2fr 1fr 1.8fr .7fr' }}>
        <TextField label={relation ? '続柄' : '関係'} value={person.relationLabel} onChange={(relationLabel) => set({ relationLabel })} max={40} placeholder={relation ? '長男' : '友人'} />
        <TextField label={corporation ? '名称' : '氏名'} required name={!corporation} value={person.name} onChange={(name) => set({ name })} max={100} />
        <TextField label="フリガナ" name={!corporation} value={person.kana} onChange={(kana) => set({ kana })} max={100} />
        {!corporation && <CompactDate label={`生年月日${ageText && `（${ageText}）`}`} value={person.birthDate} onChange={(birthDate) => set({ birthDate })} />}
        <div className="min-w-0">
          <div className="family-address-label"><span className="label">{corporation ? '主たる事務所の所在地' : '住所'}</span>{person.kind === 'relative' && !person.deceased && person.address === '' && body.testator.address !== '' && <button type="button" className="family-same-address" onClick={() => set({ address: body.testator.address })}>遺言者と同じ</button>}</div>
          <TextField hideLabel label={corporation ? '主たる事務所の所在地' : '住所'} value={person.address} onChange={(address) => set({ address })} max={200} />
        </div>
        {notarial && !corporation && <TextField label="職業" value={person.occupation} onChange={(occupation) => set({ occupation })} max={60} />}
        {!corporation && <div><span className="label">死亡</span><CheckField label="亡くなっている" checked={person.deceased} onChange={(deceased) => set({ deceased, deathDate: deceased ? person.deathDate : '', ...(deceased ? { renounced: false } : { simultaneousDeath: false }) })} /></div>}
      </div>
      {(parentRelations && (relation !== 'parent' || parents.length > 0) || person.deceased) && <div className="mt-3 flex flex-wrap items-end gap-3">
        {parentRelations && (relation !== 'parent' || parents.length > 0) && <SelectField label="親にあたる人" value={person.parentPersonId ?? ''} empty="選んでください" options={parents.map((entry) => ({ value: entry.id, label: `${entry.relationLabel} ${entry.name || '氏名未入力'}` }))} onChange={(id) => set({ parentPersonId: id || null })} />}
        {person.deceased && <DateField label="死亡日" value={person.deathDate} onChange={(deathDate) => set({ deathDate })} />}
      </div>}
      {!corporation && (!notarial || relation) && <details className="optional-details mt-3"><summary>{notarial ? '養子縁組・相続放棄などの詳しい情報' : '職業・養子縁組・相続放棄などの詳しい情報'}{(person.adopted || person.halfBlood || person.excluded || person.renounced || person.otherParent || person.fetus || person.simultaneousDeath || person.dualQualification) && '（設定あり）'}</summary><div className="flex flex-wrap items-end gap-3">
          {!notarial && <TextField label="職業" value={person.occupation} onChange={(occupation) => set({ occupation })} chars={9} max={60} />}
          {(relation === 'child' || relation === 'descendant') && <CheckField label="養子" checked={person.adopted} onChange={(adopted) => set({ adopted, adoptedOn: adopted ? person.adoptedOn : '' })} />}
          {person.adopted && <DateField label="養子縁組日" value={person.adoptedOn} onChange={(adoptedOn) => set({ adoptedOn })} />}
          {relation === 'child' && <CheckField label="現在の配偶者との子ではない（前婚の子など）" checked={person.otherParent} onChange={(otherParent) => set({ otherParent })} />}
          {relation === 'sibling' && <CheckField label="父母の一方だけが同じ" checked={person.halfBlood} onChange={(halfBlood) => set({ halfBlood })} />}
          {relation && <CheckField label="欠格・廃除" checked={person.excluded} onChange={(excluded) => set({ excluded, ...(excluded ? { renounced: false } : {}) })} />}
          {relation && !person.deceased && !person.excluded && <CheckField label="相続放棄（相続開始後の想定）" checked={person.renounced} onChange={(renounced) => set({ renounced })} />}
          {(relation === 'child' || relation === 'descendant') && <CheckField label="胎児（出生前）" checked={person.fetus} onChange={(fetus) => set({ fetus, ...(fetus && !person.name ? { name: '胎児（仮）' } : {}) })} />}
          {relation && <CheckField label="遺言者との同時死亡" checked={person.simultaneousDeath} onChange={(simultaneousDeath) => set({ simultaneousDeath, ...(simultaneousDeath ? { deceased: true, renounced: false } : {}) })} />}
          {relation && <CheckField label="複数の相続資格（続柄に併記）" checked={person.dualQualification} onChange={(dualQualification) => set({ dualQualification })} />}
        </div></details>}
    </FoldCard>
  );
}
