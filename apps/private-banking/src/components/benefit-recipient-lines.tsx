import { deemedAllocations, type Position } from "@/lib/portfolio-view";

/** 受取人名と取り分を一組にし、1人ずつ別の行で表示する。 */
export function BenefitRecipientLines({ position }: { position: Position }) {
  return <div className="benefit-recipient-lines">{deemedAllocations(position).map((allocation, index) => <span key={index}>{allocation.recipient || "未設定"} {allocation.numerator}/{allocation.denominator}</span>)}</div>;
}
