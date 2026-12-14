import { storedBenefitDetails } from "@/lib/benefit-recipients";
import { bindBenefitRecipients } from "@/lib/save-benefit-recipients";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { fxRateFor, missingFxRateMessage, parseFxRates, type FxRates } from "@/lib/fx-rates";
import { prisma } from "@/lib/prisma";
import { writeActivityLog } from "@/lib/activity-log";
import { assetCategories, positionSection, type BulkPositionRowOrder, type PositionSection } from "@/lib/portfolio-view";
import {
  calculatedOriginalAmount,
  calculatedOwnershipShare,
  liquidityForCategory,
  normalizedValuationMethod,
  positionInputSchema,
} from "@/lib/position-input";

const bulkEntryCategories = new Set(["DEPOSIT", "SECURITIES", "PRIVATE_SHARES", "HOME_REAL_ESTATE", "REAL_ESTATE", "BUSINESS_REAL_ESTATE", "IDLE_REAL_ESTATE", "OTHER_REAL_ESTATE", "INSURANCE", "INSURANCE_RIGHTS", "PERSONAL_ANNUITY", "RETIREMENT_ALLOWANCE", "LOAN_RECEIVABLE"]);

const findSnapshot = (id: number) => prisma.snapshot.findUnique({ where: { id }, include: { household: { select: { id: true, name: true, clientCode: true } } } });

/**
 * 円換算レートは明細ではなく年度に登録した値を使う。
 * レート未登録の通貨が1件でもあれば、書き込む前にまとめて弾く。
 */
function fxRatesForRows(rates: FxRates, currencies: string[]) {
  const resolved: number[] = [];
  for (const currency of currencies) {
    const rate = fxRateFor(rates, currency);
    if (rate === null) return { error: missingFxRateMessage(currency) } as const;
    resolved.push(rate);
  }
  return { rates: resolved } as const;
}

const bulkPositionInputSchema = z.object({
  snapshotId: z.coerce.number().int().positive(),
  positions: z.array(positionInputSchema).min(1).max(100),
}).superRefine((data, context) => {
  data.positions.forEach((position, index) => {
    if (position.side !== "ASSET") context.addIssue({ code: z.ZodIssueCode.custom, path: ["positions", index, "side"], message: "一括入力は資産の部のみ利用できます。" });
    if (!bulkEntryCategories.has(position.category)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["positions", index, "category"], message: "一括入力の対象外科目です。" });
  });
});

const bulkPositionUpdateSchema = z.object({
  snapshotId: z.coerce.number().int().positive(),
  positions: z.array(z.object({ id: z.coerce.number().int().positive(), data: positionInputSchema })).min(1).max(100),
}).superRefine((data, context) => {
  const ids = new Set<number>();
  data.positions.forEach((position, index) => {
    if (ids.has(position.id)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["positions", index, "id"], message: "同じ明細が重複しています。" });
    ids.add(position.id);
    if (position.data.side !== "ASSET") context.addIssue({ code: z.ZodIssueCode.custom, path: ["positions", index, "data", "side"], message: "一括修正は資産の部のみ利用できます。" });
    if (!bulkEntryCategories.has(position.data.category)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["positions", index, "data", "category"], message: "一括修正の対象外科目です。" });
  });
});

const bulkPositionManageSchema = z.object({
  snapshotId: z.coerce.number().int().positive(),
  positions: z.array(z.object({
    id: z.coerce.number().int().positive().nullable().optional(),
    data: positionInputSchema,
  })).max(100),
  rowOrders: z.array(z.object({
    previousIds: z.array(z.number().int().positive()).min(1),
    rows: z.array(z.union([
      z.object({ id: z.number().int().positive() }).strict(),
      z.object({ newIndex: z.number().int().nonnegative() }).strict(),
    ])).min(2),
  })).max(30).default([]),
}).superRefine((data, context) => {
  const ids = new Set<number>();
  data.positions.forEach((position, index) => {
    if (position.id) {
      if (ids.has(position.id)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["positions", index, "id"], message: "同じ明細が重複しています。" });
      ids.add(position.id);
    }
    const expectedSide = assetCategories.includes(position.data.category) ? "ASSET" : "LIABILITY";
    if (position.data.side !== expectedSide) context.addIssue({ code: z.ZodIssueCode.custom, path: ["positions", index, "data", "side"], message: "科目に対応する資産・負債の区分を指定してください。" });
  });
  if (!data.positions.length && !data.rowOrders.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["positions"], message: "保存する変更がありません。" });
  const orderedRefs = new Set<string>();
  for (const [index, order] of data.rowOrders.entries()) {
    const existing = new Set(order.rows.flatMap((row) => "id" in row ? [row.id] : []));
    const invalidExisting = existing.size !== order.previousIds.length || new Set(order.previousIds).size !== existing.size || order.previousIds.some((id) => !existing.has(id));
    let invalidRows = invalidExisting;
    for (const row of order.rows) {
      const ref = "id" in row ? `id:${row.id}` : `new:${row.newIndex}`;
      if (orderedRefs.has(ref) || ("newIndex" in row && (row.newIndex >= data.positions.length || data.positions[row.newIndex].id))) invalidRows = true;
      orderedRefs.add(ref);
    }
    if (invalidRows) context.addIssue({ code: z.ZodIssueCode.custom, path: ["rowOrders", index], message: "並び順の入力内容を確認してください。" });
  }
});

class BulkOrderConflict extends Error {}

async function saveRowOrders(tx: Prisma.TransactionClient, snapshotId: number, orders: BulkPositionRowOrder[], createdByIndex: Map<number, number>) {
  const positions = await tx.position.findMany({
    where: { snapshotId }, select: { id: true, side: true, includedInNetWorth: true, sortOrder: true },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  const byId = new Map(positions.map((position) => [position.id, position]));
  const editedSections = new Map<PositionSection, typeof positions>();
  for (const order of orders) {
    const ids = order.rows.map((row) => "id" in row ? row.id : createdByIndex.get(row.newIndex));
    const ordered = ids.flatMap((id) => id === undefined ? [] : byId.get(id) ?? []);
    if (ordered.length !== ids.length) throw new BulkOrderConflict();
    const section = positionSection(ordered[0]);
    if (ordered.some((position) => positionSection(position) !== section)) throw new BulkOrderConflict();
    const sectionRows = editedSections.get(section) ?? positions.filter((position) => positionSection(position) === section);
    const previousSet = new Set(order.previousIds);
    const currentIds = sectionRows.filter((position) => previousSet.has(position.id)).map((position) => position.id);
    if (currentIds.length !== order.previousIds.length || currentIds.some((id, index) => order.previousIds[index] !== id)) throw new BulkOrderConflict();
    const selected = new Set(ids);
    let cursor = 0;
    // 対象の行が占めている位置にだけ並べ直し、他の明細の相対順は保つ。
    editedSections.set(section, sectionRows.map((position) => selected.has(position.id) ? ordered[cursor++] : position));
  }
  for (const rows of editedSections.values()) {
    for (const [sortOrder, position] of rows.entries()) {
      if (position.sortOrder !== sortOrder) await tx.position.update({ where: { id: position.id }, data: { sortOrder } });
    }
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = bulkPositionInputSchema.safeParse(body);
  if (!parsed.success) {
    const rowIssue = parsed.error.issues.find((issue) => issue.path[0] === "positions" && typeof issue.path[1] === "number");
    const rowNumber = typeof rowIssue?.path[1] === "number" ? rowIssue.path[1] + 1 : null;
    return NextResponse.json(
      { error: rowNumber ? `${rowNumber}行目の入力内容を確認してください。` : "一括入力の内容を確認してください。" },
      { status: 400 },
    );
  }

  const snapshot = await findSnapshot(parsed.data.snapshotId);
  if (!snapshot) return NextResponse.json({ error: "対象年度のB/Sがありません。" }, { status: 404 });

  const recipientError = await bindBenefitRecipients(parsed.data.positions, snapshot.household.id);
  if (recipientError) return NextResponse.json({ error: recipientError }, { status: 400 });

  const resolvedRates = fxRatesForRows(parseFxRates(snapshot.fxRates), parsed.data.positions.map((data) => data.currency));
  if ("error" in resolvedRates) return NextResponse.json({ error: resolvedRates.error }, { status: 400 });

  const ids = await prisma.$transaction(async (tx) => {
    const lastPosition = await tx.position.findFirst({
      where: { snapshotId: snapshot.id, side: "ASSET" },
      orderBy: [{ sortOrder: "desc" }, { id: "desc" }],
      select: { sortOrder: true },
    });
    let sortOrder = (lastPosition?.sortOrder ?? -1) + 1;
    const createdIds: number[] = [];
    for (const [index, data] of parsed.data.positions.entries()) {
      const { allocations: _allocations, ...positionData } = data;
      void _allocations;
      const fxRate = resolvedRates.rates[index];
      const originalAmount = calculatedOriginalAmount(data);
      const valueJpy = Math.round(originalAmount * fxRate);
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
          includedInNetWorth: data.category !== "GUARANTEE",
          sortOrder,
        },
        select: { id: true },
      });
      createdIds.push(created.id);
      sortOrder += 1;
    }
    await tx.snapshot.update({ where: { id: snapshot.id }, data: { updatedAt: new Date() } });
    await writeActivityLog(tx, { householdId: snapshot.household.id, householdName: snapshot.household.name, clientCode: snapshot.household.clientCode, action: "CREATE", entityType: "POSITION", entityId: snapshot.id, summary: `明細を${createdIds.length}件まとめて登録` });
    return createdIds;
  });

  return NextResponse.json({ ids, count: ids.length }, { status: 201 });
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = bulkPositionUpdateSchema.safeParse(body);
  if (!parsed.success) {
    const rowIssue = parsed.error.issues.find((issue) => issue.path[0] === "positions" && typeof issue.path[1] === "number");
    const rowNumber = typeof rowIssue?.path[1] === "number" ? rowIssue.path[1] + 1 : null;
    return NextResponse.json(
      { error: rowNumber ? `${rowNumber}行目の入力内容を確認してください。` : "一括修正の内容を確認してください。" },
      { status: 400 },
    );
  }

  const snapshot = await findSnapshot(parsed.data.snapshotId);
  if (!snapshot) return NextResponse.json({ error: "対象年度のB/Sがありません。" }, { status: 404 });

  const recipientError = await bindBenefitRecipients(parsed.data.positions.map((position) => position.data), snapshot.household.id);
  if (recipientError) return NextResponse.json({ error: recipientError }, { status: 400 });

  const resolvedRates = fxRatesForRows(parseFxRates(snapshot.fxRates), parsed.data.positions.map((position) => position.data.currency));
  if ("error" in resolvedRates) return NextResponse.json({ error: resolvedRates.error }, { status: 400 });

  const requestedIds = parsed.data.positions.map((position) => position.id);
  const registeredPositions = await prisma.position.findMany({
    where: { id: { in: requestedIds }, snapshotId: snapshot.id },
    select: { id: true },
  });
  if (registeredPositions.length !== requestedIds.length) {
    return NextResponse.json({ error: "対象年度に存在しない明細が含まれています。画面を更新してください。" }, { status: 409 });
  }

  await prisma.$transaction(async (tx) => {
    for (const [index, position] of parsed.data.positions.entries()) {
      const data = position.data;
      const { allocations: _allocations, ...positionData } = data;
      void _allocations;
      const fxRate = resolvedRates.rates[index];
      const originalAmount = calculatedOriginalAmount(data);
      const valueJpy = Math.round(originalAmount * fxRate);
      await tx.position.update({
        where: { id: position.id },
        data: {
          ...positionData,
          assetDetails: storedBenefitDetails(positionData.assetDetails),
          ownershipShare: calculatedOwnershipShare(data),
          valuationMethod: normalizedValuationMethod(data),
          liquidity: liquidityForCategory(data.category),
          originalAmount: new Prisma.Decimal(originalAmount),
          fxRate: new Prisma.Decimal(fxRate),
          valueJpy: new Prisma.Decimal(valueJpy),
          includedInNetWorth: data.category !== "GUARANTEE",
        },
      });
    }
    await tx.snapshot.update({ where: { id: snapshot.id }, data: { updatedAt: new Date() } });
    await writeActivityLog(tx, { householdId: snapshot.household.id, householdName: snapshot.household.name, clientCode: snapshot.household.clientCode, action: "UPDATE", entityType: "POSITION", entityId: snapshot.id, summary: `明細を${requestedIds.length}件まとめて更新` });
  });

  return NextResponse.json({ ids: requestedIds, count: requestedIds.length });
}

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = bulkPositionManageSchema.safeParse(body);
  if (!parsed.success) {
    const rowIssue = parsed.error.issues.find((issue) => issue.path[0] === "positions" && typeof issue.path[1] === "number");
    const rowNumber = typeof rowIssue?.path[1] === "number" ? rowIssue.path[1] + 1 : null;
    return NextResponse.json(
      { error: rowNumber ? `${rowNumber}行目の入力内容を確認してください。` : "表の入力内容を確認してください。" },
      { status: 400 },
    );
  }

  const snapshot = await findSnapshot(parsed.data.snapshotId);
  if (!snapshot) return NextResponse.json({ error: "対象年度のB/Sがありません。" }, { status: 404 });

  const recipientError = await bindBenefitRecipients(parsed.data.positions.map((position) => position.data), snapshot.household.id);
  if (recipientError) return NextResponse.json({ error: recipientError }, { status: 400 });

  const resolvedRates = fxRatesForRows(parseFxRates(snapshot.fxRates), parsed.data.positions.map((position) => position.data.currency));
  if ("error" in resolvedRates) return NextResponse.json({ error: resolvedRates.error }, { status: 400 });

  const requestedIds = parsed.data.positions.flatMap((position) => position.id ? [position.id] : []);
  if (requestedIds.length > 0) {
    const registeredPositions = await prisma.position.findMany({
      where: { id: { in: requestedIds }, snapshotId: snapshot.id },
      select: { id: true },
    });
    if (registeredPositions.length !== requestedIds.length) {
      return NextResponse.json({ error: "対象年度に存在しない明細が含まれています。画面を更新してください。" }, { status: 409 });
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const sortOrders = new Map<string, number>();
    const updatedIds: number[] = [];
    const createdIds: number[] = [];
    const createdByIndex = new Map<number, number>();

    for (const [index, position] of parsed.data.positions.entries()) {
      const data = position.data;
      const { allocations: _allocations, ...positionData } = data;
      void _allocations;
      const fxRate = resolvedRates.rates[index];
      const originalAmount = calculatedOriginalAmount(data);
      const valueJpy = Math.round(originalAmount * fxRate);
      const normalizedData = {
        ...positionData,
        assetDetails: storedBenefitDetails(positionData.assetDetails),
        ownershipShare: calculatedOwnershipShare(data),
        valuationMethod: normalizedValuationMethod(data),
        liquidity: liquidityForCategory(data.category),
        originalAmount: new Prisma.Decimal(originalAmount),
        fxRate: new Prisma.Decimal(fxRate),
        valueJpy: new Prisma.Decimal(valueJpy),
        includedInNetWorth: data.category !== "GUARANTEE",
      };

      if (position.id) {
        await tx.position.update({ where: { id: position.id }, data: normalizedData });
        updatedIds.push(position.id);
      } else {
        const group = `${normalizedData.side}-${normalizedData.includedInNetWorth}`;
        let sortOrder = sortOrders.get(group);
        if (sortOrder === undefined) {
          const lastPosition = await tx.position.findFirst({
            where: { snapshotId: snapshot.id, side: normalizedData.side, includedInNetWorth: normalizedData.includedInNetWorth },
            orderBy: [{ sortOrder: "desc" }, { id: "desc" }],
            select: { sortOrder: true },
          });
          sortOrder = (lastPosition?.sortOrder ?? -1) + 1;
        }
        const created = await tx.position.create({
          data: { ...normalizedData, snapshotId: snapshot.id, sortOrder },
          select: { id: true },
        });
        createdIds.push(created.id);
        createdByIndex.set(index, created.id);
        sortOrders.set(group, sortOrder + 1);
      }
    }
    if (parsed.data.rowOrders.length) await saveRowOrders(tx, snapshot.id, parsed.data.rowOrders, createdByIndex);
    await tx.snapshot.update({ where: { id: snapshot.id }, data: { updatedAt: new Date() } });
    const summary = `表で明細を${updatedIds.length}件更新・${createdIds.length}件登録${parsed.data.rowOrders.length ? "・並び順を更新" : ""}`;
    await writeActivityLog(tx, { householdId: snapshot.household.id, householdName: snapshot.household.name, clientCode: snapshot.household.clientCode, action: "UPDATE", entityType: "POSITION", entityId: snapshot.id, summary });
    return { updatedIds, createdIds };
  }, parsed.data.rowOrders.length ? { isolationLevel: Prisma.TransactionIsolationLevel.Serializable } : undefined).catch((error: unknown) => {
    if (error instanceof BulkOrderConflict || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034")) return null;
    throw error;
  });
  if (!result) return NextResponse.json({ error: "保存中に並び順が更新されました。画面を再読み込みして確認してください。" }, { status: 409 });

  return NextResponse.json({
    ...result,
    count: result.updatedIds.length + result.createdIds.length,
  });
}
