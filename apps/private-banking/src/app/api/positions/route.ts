import { storedBenefitDetails } from "@/lib/benefit-recipients";
import { bindBenefitRecipients } from "@/lib/save-benefit-recipients";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { fxRateFor, missingFxRateMessage, parseFxRates } from "@/lib/fx-rates";
import { prisma } from "@/lib/prisma";
import { calculatedOriginalAmount, calculatedOwnershipShare, liquidityForCategory, normalizedValuationMethod, positionInputErrorMessage, positionInputSchema } from "@/lib/position-input";
import { writeActivityLog } from "@/lib/activity-log";

const deleteSchema = z.object({ ids: z.array(z.number().int().positive()).min(1) });

/** 選んだ明細をまとめて削除する。途中で失敗したら1件も消さない。 */
export async function DELETE(request: Request) {
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "削除する明細を確認してください。" }, { status: 400 });
  const positions = await prisma.position.findMany({ where: { id: { in: parsed.data.ids } }, include: { snapshot: { include: { household: { select: { id: true, name: true, clientCode: true } } } } } });
  if (positions.length === 0) return NextResponse.json({ error: "削除対象が見つかりません。" }, { status: 404 });
  const { snapshot } = positions[0];
  if (positions.some((position) => position.snapshotId !== snapshot.id)) return NextResponse.json({ error: "別の年度の明細は、まとめて削除できません。" }, { status: 400 });
  const { household } = snapshot;
  await prisma.$transaction(async (tx) => {
    await tx.position.deleteMany({ where: { id: { in: positions.map((position) => position.id) } } });
    await tx.snapshot.update({ where: { id: snapshot.id }, data: { updatedAt: new Date() } });
    for (const position of positions) {
      await writeActivityLog(tx, { householdId: household.id, householdName: household.name, clientCode: household.clientCode, action: "DELETE", entityType: "POSITION", entityId: position.id, summary: `明細「${position.name}」を削除`, details: { snapshotId: snapshot.id, category: position.category, valueJpy: Number(position.valueJpy) } });
    }
  });
  return new NextResponse(null, { status: 204 });
}

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = positionInputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: positionInputErrorMessage(parsed.error) }, { status: 400 });

  // 顧客をまたいで現在年度を拾わないよう、対象年度は必ず呼び出し側から受け取る。
  const requestedSnapshotId = Number(body.snapshotId);
  if (!Number.isInteger(requestedSnapshotId) || requestedSnapshotId <= 0) {
    return NextResponse.json({ error: "対象年度を指定してください。" }, { status: 400 });
  }
  const insertAfterId = body.insertAfterId == null ? null : Number(body.insertAfterId);
  if (insertAfterId !== null && (!Number.isInteger(insertAfterId) || insertAfterId <= 0)) {
    return NextResponse.json({ error: "追加する位置を確認してください。" }, { status: 400 });
  }
  const snapshot = await prisma.snapshot.findUnique({ where: { id: requestedSnapshotId } });
  if (!snapshot) return NextResponse.json({ error: "対象年度のB/Sがありません。" }, { status: 404 });
  const household = await prisma.household.findUnique({ where: { id: snapshot.householdId }, select: { id: true, name: true, clientCode: true } });
  if (!household) return NextResponse.json({ error: "顧客が見つかりません。" }, { status: 404 });

  const data = parsed.data;
  const recipientError = await bindBenefitRecipients([data], household.id);
  if (recipientError) return NextResponse.json({ error: recipientError }, { status: 400 });
  const { allocations, ...positionData } = data;
  const familyMemberCount = allocations.length === 0 ? 0 : await prisma.familyMember.count({
    where: { householdId: household.id, id: { in: allocations.map((allocation) => allocation.familyMemberId) } },
  });
  if (familyMemberCount !== allocations.length) {
    return NextResponse.json({ error: "取得者・負担者に、この顧客へ登録されていない人が含まれています。" }, { status: 400 });
  }
  // 円換算レートは明細ではなく年度に登録した値を使う。
  const fxRate = fxRateFor(parseFxRates(snapshot.fxRates), data.currency);
  if (fxRate === null) return NextResponse.json({ error: missingFxRateMessage(data.currency) }, { status: 400 });

  const originalAmount = calculatedOriginalAmount(data);
  const valueJpy = Math.round(originalAmount * fxRate);
  const includedInNetWorth = data.category !== "GUARANTEE";
  const position = await prisma.$transaction(async (tx) => {
    const siblings = await tx.position.findMany({
      where: data.side === "ASSET"
        ? { snapshotId: snapshot.id, side: "ASSET" }
        : { snapshotId: snapshot.id, side: "LIABILITY", includedInNetWorth },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, sortOrder: true },
    });
    // 差し込む先が同じ区分に無い（登録画面で区分を変えた・別の画面で削除された）ときは末尾へ入れる。
    const insertIndex = insertAfterId === null ? -1 : siblings.findIndex((sibling) => sibling.id === insertAfterId);
    let sortOrder = (siblings.at(-1)?.sortOrder ?? -1) + 1;
    if (insertIndex >= 0) {
      // 後ろの明細を1つずつ送って空ける。番号の重複や飛びも、ここで並びどおりに振り直す。
      sortOrder = insertIndex + 1;
      for (const [index, sibling] of siblings.entries()) {
        const next = index > insertIndex ? index + 1 : index;
        if (sibling.sortOrder !== next) await tx.position.update({ where: { id: sibling.id }, data: { sortOrder: next } });
      }
    }
    const created = await tx.position.create({
      data: {
        ...positionData,
          assetDetails: storedBenefitDetails(positionData.assetDetails),
        ownershipShare: calculatedOwnershipShare(data),
        valuationMethod: normalizedValuationMethod(data),
        liquidity: liquidityForCategory(data.category),
        snapshotId: snapshot.id,
        originalAmount: new Prisma.Decimal(originalAmount),
        fxRate: new Prisma.Decimal(fxRate),
        valueJpy: new Prisma.Decimal(valueJpy),
        includedInNetWorth,
        sortOrder,
        allocations: allocations.length > 0 ? { create: allocations.map((allocation) => ({
          ...allocation,
          householdId: household.id,
          role: data.side === "ASSET" ? "ACQUIRER" : "DEBT_BEARER",
        })) } : undefined,
      },
    });
    await tx.snapshot.update({ where: { id: snapshot.id }, data: { updatedAt: new Date() } });
    await writeActivityLog(tx, { householdId: household.id, householdName: household.name, clientCode: household.clientCode, action: "CREATE", entityType: "POSITION", entityId: created.id, summary: `明細「${created.name}」を登録`, details: { snapshotId: snapshot.id, category: created.category, valueJpy } });
    return created;
  });
  return NextResponse.json({ id: position.id }, { status: 201 });
}
