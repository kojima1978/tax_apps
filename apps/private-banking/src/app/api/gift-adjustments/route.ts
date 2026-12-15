import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { giftAdjustmentsOf, giftAdjustmentsSchema, giftMemberIds } from "@/lib/gift-adjustments";
import { giftRecordsInclude, giftRecordsOf } from "@/lib/normalized-estate-records";
import { prisma } from "@/lib/prisma";
import { writeActivityLog } from "@/lib/activity-log";

const schema = z.object({ snapshotId: z.number().int().positive(), expectedUpdatedAt: z.string().datetime(), adjustments: giftAdjustmentsSchema }).strict();
export async function PUT(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "入力内容を確認してください。" }, { status: 400 });
  const snapshot = await prisma.snapshot.findUnique({ where: { id: parsed.data.snapshotId }, include: { household: true, ...giftRecordsInclude } });
  if (!snapshot) return NextResponse.json({ error: "対象年度が見つかりません。" }, { status: 404 });
  const result = await prisma.$transaction(async (tx) => {
    // 親族の削除と受贈者の保存を顧客単位で直列化する。
    await tx.$executeRaw`UPDATE "Household" SET "updatedAt" = "updatedAt" WHERE id = ${snapshot.householdId}`;
    const ids = [...giftMemberIds(parsed.data.adjustments)];
    const members = await tx.familyMember.findMany({ where: { householdId: snapshot.householdId, id: { in: ids } }, select: { id: true } });
    if (members.length !== ids.length) return "recipient";
    // 贈与の中身が変わったときだけ旧い計算を外す。開いて保存し直しただけで「相続税未計算」に戻さない。
    const giftsChanged = JSON.stringify(giftAdjustmentsOf(parsed.data.adjustments)) !== JSON.stringify(giftRecordsOf(snapshot));
    const updated = await tx.snapshot.updateMany({
      where: { id: snapshot.id, updatedAt: new Date(parsed.data.expectedUpdatedAt) },
      data: { giftAdjustments: parsed.data.adjustments as Prisma.InputJsonValue, ...(giftsChanged ? { inheritanceTaxCalculation: Prisma.DbNull, estimatedInheritanceTax: 0, inheritanceTaxUpdatedAt: null } : {}), updatedAt: new Date() },
    });
    if (!updated.count) return "conflict";
    await writeActivityLog(tx, { householdId: snapshot.householdId, householdName: snapshot.household.name, clientCode: snapshot.household.clientCode, action: "UPDATE", entityType: "GIFT", entityId: snapshot.id, summary: `生前贈与${parsed.data.adjustments.assets.length}件・贈与税額${parsed.data.adjustments.taxes.length}件を保存`, details: { snapshotId: snapshot.id } });
    return "ok";
  });
  if (result !== "ok") return NextResponse.json({ error: result === "recipient" ? "受贈者に、この顧客に登録されていない親族が含まれています。" : "年度または親族情報が更新されています。再読み込みしてから保存してください。" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
