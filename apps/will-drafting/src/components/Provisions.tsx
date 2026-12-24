'use client';

import type { ReactNode } from 'react';
import { assetTitle } from '@/src/lib/asset-types';
import { emptyActor, EXPERT_TOPICS, type Actor, type CaseBody, type ExpertTopic, type Person } from '@/src/lib/schema';
import { useCase } from './case-context';
import { CheckField, DateField, NumberField, Section, SelectField, TextField } from './fields';
import { PortionEditor } from './PortionEditor';

type ProvisionValues = CaseBody['provisions'];

const MESSAGE_EXAMPLES = [
  { label: '分け方の理由', text: 'このように分けたのは、' },
  { label: '家族への感謝', text: 'これまで支えてくれた家族に、心から感謝しています。' },
  { label: '仲よく暮らす願い', text: 'これからも家族で助け合い、仲よく暮らしてください。' },
  { label: '遺留分への願い', text: '私の考えを酌み、遺留分に関する請求をしないよう願っています。' },
];
const REVOCATION = [{ value: 'unknown', label: '未確認' }, { value: 'none', label: 'ない' }, { value: 'exists', label: 'ある' }];

const Block = ({ id, title, children }: { id?: string; title: string; children: ReactNode }) =>
  <div id={id} className="border-t py-3 first:border-t-0 first:pt-0"><h3 className="mb-2 font-bold">{title}</h3>{children}</div>;

export function Provisions({ persons }: { persons: Person[] }) {
  const { body, edit } = useCase();
  const { executor, rites, debts, residence, revocation, message } = body.provisions;
  const set = <K extends keyof ProvisionValues>(key: K, patch: Partial<ProvisionValues[K]>) =>
    edit((current) => ({ ...current, provisions: { ...current.provisions, [key]: { ...current.provisions[key], ...patch } } }));
  const people = persons.filter((person) => person.kind !== 'corporation');
  const choices = people.map((person) => ({ value: person.id, label: person.name || '氏名未入力' }));
  const assetsOf = (types: string[]) => body.assets.filter((asset) => types.includes(asset.type)).map((asset) => ({ value: asset.id, label: assetTitle(asset) }));
  return (
    <Section title="その他の定め">
      <div id="other-provisions" className="grid gap-x-8 xl:grid-cols-2">
        <div className="min-w-0">
        <Block id="executor" title="遺言執行者">
          <ActorEditor hideLabel label="遺言執行者" persons={persons} value={executor.primary} onChange={(primary) => set('executor', { primary })} />
          {executor.primary && <div className="mt-3"><ActorEditor label="予備の遺言執行者" persons={persons} value={executor.next} onChange={(next) => set('executor', { next })} />
            <div className="mt-2 flex flex-wrap items-end gap-4">
              <CheckField label="権限（預貯金の解約・登記など）を文案に書く" checked={executor.power} onChange={(power) => set('executor', { power })} />
              <TextField label="報酬（空なら書かない）" value={executor.fee} onChange={(fee) => set('executor', { fee })} chars={26} max={300} placeholder="遺産総額の1パーセント" />
            </div></div>}
        </Block>
        <Block id="debts" title="債務・葬儀費用を負担する人">
          <PortionEditor label="債務・葬儀費用" persons={persons} value={debts.shares} onChange={(shares) => set('debts', { shares })} />
          <p className="hint mt-1">債権者には、この定めだけでは対抗できません。</p>
        </Block>
        <Block id="residence" title="配偶者居住権">
          <CheckField label="配偶者居住権を定める" checked={residence.enabled} onChange={(enabled) => set('residence', { enabled, personId: enabled && !residence.personId ? body.persons.find((person) => person.relation === 'spouse' && !person.deceased)?.id ?? null : residence.personId })} />
          {residence.enabled && <div className="mt-2 flex flex-wrap items-end gap-3">
            <SelectField label="配偶者" value={residence.personId ?? ''} empty="選んでください" options={people.filter((person) => person.relation === 'spouse').map((person) => ({ value: person.id, label: person.name || '氏名未入力' }))} onChange={(id) => set('residence', { personId: id || null })} />
            <SelectField label="建物" value={residence.buildingAssetId ?? ''} empty="選んでください" options={assetsOf(['building', 'condominium'])} onChange={(id) => set('residence', { buildingAssetId: id || null })} />
            <SelectField label="敷地" value={residence.landAssetId ?? ''} empty="なし" options={assetsOf(['land', 'leasehold'])} onChange={(id) => set('residence', { landAssetId: id || null })} />
            <SelectField label="存続期間" value={residence.term} options={[{ value: 'life', label: '終身' }, { value: 'years', label: '年数を決める' }]} onChange={(term) => set('residence', { term })} />
            {residence.term === 'years' && <NumberField label="年数" digits={3} unit="年" min={1} max={100} value={residence.years} onChange={(years) => set('residence', { years })} />}
            <NumberField label="居住権の評価額" value={residence.buildingValue} onChange={(buildingValue) => set('residence', { buildingValue })} />
            {residence.landAssetId && <NumberField label="敷地利用権の評価額" value={residence.landValue} onChange={(landValue) => set('residence', { landValue })} />}
            <CheckField label="建物を配偶者以外の人と共有している" checked={residence.sharedWithOthers} onChange={(sharedWithOthers) => set('residence', { sharedWithOthers })} />
          </div>}
        </Block>
        <Block id="message" title="付言事項">
          <div className="mb-2 flex flex-wrap items-center gap-2"><span className="hint">書き出しの例を足す</span>
            {MESSAGE_EXAMPLES.map((example) => <button key={example.label} type="button" className="btn btn-small" onClick={() => set('message', { text: [message.text, example.text].filter(Boolean).join('\n') })}>{example.label}</button>)}
          </div>
          <TextField hideLabel label="付言事項" value={message.text} onChange={(text) => set('message', { text })} chars={52} max={5000} rows={5} />
          <p className="hint">付言事項には法律上の効力がありません。</p>
        </Block>
        </div>
        <div className="min-w-0 border-t pt-3 xl:border-t-0 xl:pt-0">
        <Block title="祭祀を引き継ぐ人"><SelectField hideLabel label="祭祀を引き継ぐ人" value={rites.personId ?? ''} empty="決めない" options={choices} onChange={(id) => set('rites', { personId: id || null })} /></Block>
        <Block id="revocation" title="前の遺言の撤回">
          <div className="flex flex-wrap items-end gap-3">
            <SelectField label="前に作った遺言" value={revocation.status} options={REVOCATION} onChange={(status) => set('revocation', { status })} />
            {revocation.status === 'exists' && <>
              <SelectField label="撤回する範囲" value={revocation.scope} options={[{ value: 'all', label: 'すべて撤回する' }, { value: 'one', label: '公正証書を1つだけ撤回する' }]} onChange={(scope) => set('revocation', { scope })} />
              <DateField label="作成日" value={revocation.date} onChange={(date) => set('revocation', { date })} />
              {revocation.scope === 'one' && <>
                <TextField label="公証役場" value={revocation.office} onChange={(office) => set('revocation', { office })} chars={14} max={100} />
                <TextField label="証書番号" value={revocation.number} onChange={(number) => set('revocation', { number })} chars={10} max={60} placeholder="令和5年123" />
              </>}
            </>}
          </div>
        </Block>
        <Block id="expert" title="このアプリで文案を作れない事項">
          <p className="hint mb-1">あてはまるものに印を付けると、「専門家に確認」に出ます。</p>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {(Object.keys(EXPERT_TOPICS) as ExpertTopic[]).map((topic) => <CheckField key={topic} label={EXPERT_TOPICS[topic]} checked={body.expertTopics.includes(topic)}
              onChange={(checked) => edit((current) => ({ ...current, expertTopics: checked ? [...current.expertTopics, topic] : current.expertTopics.filter((entry) => entry !== topic) }))} />)}
          </div>
        </Block>
        </div>
      </div>
    </Section>
  );
}

const OUTSIDE = '#outside';

/** 登録した人から選ぶか、この案件だけの人・法人として入れる */
function ActorEditor({ label, hideLabel, persons, value, onChange }: { label: string; hideLabel?: boolean; persons: Person[]; value: Actor | null; onChange: (value: Actor | null) => void }) {
  const set = (patch: Partial<Actor>) => value && onChange({ ...value, ...patch });
  return (
    <div className="flex flex-wrap items-end gap-3">
      <SelectField hideLabel={hideLabel} label={label} value={value === null ? '' : value.personId ?? OUTSIDE} empty="決めない" options={[...persons.map((person) => ({ value: person.id, label: person.name || '氏名未入力' })), { value: OUTSIDE, label: 'その他の人・法人' }]}
        onChange={(id) => onChange(id === '' ? null : emptyActor(id === OUTSIDE ? null : id))} />
      {value && value.personId === null && <>
        <CheckField label="法人" checked={value.isCorporation} onChange={(isCorporation) => set({ isCorporation, birthDate: isCorporation ? '' : value.birthDate })} />
        <TextField label={value.isCorporation ? '名称' : '氏名'} name={!value.isCorporation} value={value.name} onChange={(name) => set({ name })} chars={14} max={100} />
        {!value.isCorporation && <DateField label="生年月日" value={value.birthDate} onChange={(birthDate) => set({ birthDate })} />}
        <TextField label={value.isCorporation ? '主たる事務所の所在地' : '住所'} value={value.address} onChange={(address) => set({ address })} chars={28} />
        {!value.isCorporation && <TextField label="職業" value={value.occupation} onChange={(occupation) => set({ occupation })} chars={9} max={60} />}
      </>}
      {value && <CheckField label="破産者（執行者になれません）" checked={value.bankrupt} onChange={(bankrupt) => set({ bankrupt })} />}
    </div>
  );
}
