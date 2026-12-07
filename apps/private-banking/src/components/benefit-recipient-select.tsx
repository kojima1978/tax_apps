"use client";

import type { SelectHTMLAttributes } from "react";
import { benefitMember, type BenefitMember } from "@/lib/benefit-recipients";
import { relationshipLabels, type Relationship } from "@/lib/family";
import type { BenefitAllocation } from "@/lib/portfolio-view";

type Selection = Pick<BenefitAllocation, "recipient" | "familyMemberId">;
export function BenefitRecipientSelect({ selection, members, people, onSelect, ...props }: Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange" | "onSelect"> & {
  selection: Selection; members: readonly BenefitMember[]; people: string[]; onSelect: (value: Selection) => void;
}) {
  const member = benefitMember(selection, members);
  const value = member ? `member:${member.id}` : selection.recipient;
  const names = people.filter((name) => !members.some((item) => item.name === name));
  if (!member && selection.recipient && !names.includes(selection.recipient)) names.unshift(selection.recipient);
  return <select {...props} value={value} onChange={(event) => {
    const selected = members.find((item) => `member:${item.id}` === event.target.value);
    onSelect(selected ? { recipient: selected.name, familyMemberId: selected.id } : { recipient: event.target.value, familyMemberId: undefined });
  }}>
    <option value="">未選択</option>
    {members.map((item) => <option key={item.id} value={`member:${item.id}`}>{item.name}{members.filter((other) => other.name === item.name).length > 1 ? `（${relationshipLabels[item.relationship as Relationship] ?? "親族"}・ID ${item.id}）` : ""}</option>)}
    {names.map((name) => <option key={name} value={name}>{name}</option>)}
  </select>;
}
