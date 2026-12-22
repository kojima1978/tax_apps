import type { MatterSelection } from './matters';
import { isBlankSlot, slotDiffersFromRecord, deceasedDiffersFromRecord, type PrincipalForm } from './principalLink';

/** 画面を離れると失われる手入力。印や書類の選び直しは手間が小さいので数えない */
export type UnsavedInputSource = {
  deceased: { name: string; birthInput: string; record?: { name: string; birthDate: string } };
  principals: PrincipalForm[];
  selection: MatterSelection;
  extraMatters: string;
  /** 台帳から住所・生年月日を読めず、手で入れた復代理人の内容（読めたときは選び直せば戻るので渡さない） */
  subAgent: { address: string; birthInput: string } | null;
};

/**
 * DB に残っていない手入力を1つの文字列にする（無ければ空文字）。
 * DB から入れたまま・登録したままの人は、選び直せば戻るので入れない。
 */
export function unsavedInputKey({ deceased, principals, selection, extraMatters, subAgent }: UnsavedInputSource): string {
  const values: string[][] = [];
  const add = (label: string, ...texts: string[]) => {
    const trimmed = texts.map((text) => text.trim());
    if (trimmed.some(Boolean)) values.push([label, ...trimmed]);
  };
  if (!deceased.record || deceasedDiffersFromRecord(deceased, deceased.record)) {
    add('deceased', deceased.name, deceased.birthInput);
  }
  for (const slot of principals) {
    if (isBlankSlot(slot) || (slot.record && !slotDiffersFromRecord(slot, slot.record))) continue;
    add('principal', slot.name, slot.address, slot.representative, slot.birthInput);
  }
  for (const [id, { text }] of Object.entries(selection)) if (text.trim()) add('matter', id, text);
  add('extra', extraMatters);
  if (subAgent) add('subAgent', subAgent.address, subAgent.birthInput);
  return values.length > 0 ? JSON.stringify(values) : '';
}

/** 外した・入れ替えた欄を戻すための控え */
export type SlotUndo = { action: 'removed' | 'replaced'; slot: PrincipalForm; index: number };

/** 控えの欄を元の位置へ戻す。入れ替えた欄がまだあればその中身を、外した欄なら元の順番へ */
export function restoreSlot(slots: PrincipalForm[], { slot, index }: SlotUndo, forcedKind: PrincipalForm['kind'] | null): PrincipalForm[] {
  const restored = forcedKind ? { ...slot, kind: forcedKind } : slot;
  if (slots.some(({ id }) => id === slot.id)) return slots.map((current) => (current.id === slot.id ? restored : current));
  return [...slots.slice(0, index), restored, ...slots.slice(index)];
}
