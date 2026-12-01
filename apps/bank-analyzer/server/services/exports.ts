// 取引の CSV・Excel の書き出し（Django 版 views/export.py の export_csv / export_csv_filtered /
// export_xlsx_by_category / export_monthly_cashflow_xlsx）。
//
// Django 版との違い:
// - 残高が空の取引が1件でもあると、残高の列がまるごと小数（`10000.0`）で書かれていた
//   （pandas が列を float にするため）。整数のまま書く
// - 分類名に Excel のシート名に使えない文字（`/` `:` `[` など）があると 500 で落ちていた。
//   使えない文字は全角に寄せ、31文字で切って重なったものには `(2)` を付ける
// - 多額取引のシート名は「しきい値 ÷ 1万」の切り捨てだったので、9,999円以下なら「0万円以上」、
//   15,000円なら「1万円以上」と中身と違う名前になっていた。万で割り切れないときは円で書く
// - 書き出しの種類（transfers / flagged / all）に無いものは「取引データ」として全件を
//   出していた。知らない種類は弾く
// - 資金移動の CSV は取込のときに付けた印（is_transfer）で選んでいたが、画面の一覧は表示のたびに
//   判定し直している（段階4）。印は付け直されないので、直接入力した取引や設定を変えた後は
//   画面に出ている組が CSV に無かった。画面と同じ判定・同じ絞り込みで、組ごとに出金→入金の順に出す
// - 質問候補の CSV はキーワードで絞り込んでいる最中でも全件を、日付順で出していた。
//   画面と同じキーワード・同じ並びで出す

import ExcelJS from 'exceljs';
import type { PrismaClient } from '@prisma/client';
import {
  filterTransactions,
  monthlyCashflow,
  parseAmountInput,
  parseSort,
  sortTransactions,
  transferPairs,
  type TransactionFilter,
} from '../lib/aggregate.js';
import { sortCategories } from '../lib/categories.js';
import { warekiMonthShort, warekiShort } from '../lib/dates.js';
import { exportFileName } from '../lib/exportFileName.js';
import { matchesAllKeywords, splitKeywords } from '../lib/text.js';
import { toDateString, toId } from '../json.js';
import { getAppSettings } from './settings.js';
import { buildInheritanceReview } from './inheritanceReview.js';
import { addInheritanceReviewSheets } from './inheritanceReviewXlsx.js';
import { holderLabel, holderRoleOf, type HolderRole } from '../lib/holder.js';

// ---------------------------------------------------------------------------
// 読み出し
// ---------------------------------------------------------------------------

export type ExportRow = {
  id: number;
  accountId: number | null;
  date: string | null;
  bankName: string | null;
  branchName: string | null;
  accountType: string | null;
  accountNumber: string | null;
  description: string | null;
  amountOut: number;
  amountIn: number;
  balance: number | null;
  category: string;
  memo: string | null;
  isFlagged: boolean;
  isLarge: boolean;
  isTransfer: boolean;
  holderRole: HolderRole;
  holder: string | null;
};

// 案件の取引を日付 → id の順で（日付の無いものは最後）
export async function loadRows(db: PrismaClient, caseId: bigint): Promise<ExportRow[]> {
  const rows = await db.transaction.findMany({
    where: { caseId },
    include: { account: true },
    orderBy: [{ date: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
  });
  return rows.map((t) => ({
    id: toId(t.id),
    accountId: t.accountId === null ? null : toId(t.accountId),
    date: toDateString(t.date),
    bankName: t.account?.bankName ?? null,
    branchName: t.account?.branchName ?? null,
    accountType: t.account?.accountType ?? null,
    accountNumber: t.account?.accountNumber ?? null,
    description: t.description,
    amountOut: t.amountOut,
    amountIn: t.amountIn,
    balance: t.balance,
    category: t.category,
    memo: t.memo,
    isFlagged: t.isFlagged,
    isLarge: t.isLarge,
    isTransfer: t.isTransfer,
    holderRole: holderRoleOf(t.account?.holderRole),
    holder: t.account?.holder ?? null,
  }));
}

async function caseName(db: PrismaClient, caseId: bigint): Promise<string> {
  const c = await db.case.findUniqueOrThrow({ where: { id: caseId }, select: { name: true } });
  return c.name;
}

// ---------------------------------------------------------------------------
// 列（Django 版 handlers/transaction.py の FIELD_LABELS の順）
// ---------------------------------------------------------------------------

type Column = { label: string; value: (r: ExportRow) => string | number | null; amount?: boolean };

const COLUMNS = {
  date: { label: '日付', value: (r) => warekiShort(r.date) },
  bankName: { label: '銀行名', value: (r) => r.bankName },
  branchName: { label: '支店名', value: (r) => r.branchName },
  accountType: { label: '種別', value: (r) => r.accountType },
  accountNumber: { label: '口座番号', value: (r) => r.accountNumber },
  description: { label: '摘要', value: (r) => r.description },
  amountOut: { label: '払戻', value: (r) => r.amountOut, amount: true },
  amountIn: { label: 'お預り', value: (r) => r.amountIn, amount: true },
  balance: { label: '残高', value: (r) => r.balance, amount: true },
  category: { label: '分類', value: (r) => r.category },
  memo: { label: 'メモ', value: (r) => r.memo },
  // 相続人の口座がある案件だけ（口座番号の後ろ）。無い案件の CSV は列を足す前と同じ形のまま
  holder: { label: '名義', value: (r) => holderLabel(r.holderRole, r.holder) },
} satisfies Record<string, Column>;

const hasHeirAccount = (rows: readonly ExportRow[]) => rows.some((r) => r.holderRole === 'heir');

function columns({ memo = false, balance = true, holder = false } = {}): Column[] {
  const { memo: memoColumn, balance: balanceColumn, holder: holderColumn, ...rest } = COLUMNS;
  const list: Column[] = Object.values(rest);
  if (balance) list.splice(list.indexOf(COLUMNS.amountIn) + 1, 0, balanceColumn);
  if (holder) list.splice(list.indexOf(COLUMNS.accountNumber) + 1, 0, holderColumn);
  if (memo) list.push(memoColumn);
  return list;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

export type ExportFile = { filename: string; contentType: string; body: Uint8Array<ArrayBuffer> | string };

export type ExportResult = { ok: true; file: ExportFile } | { ok: false; error: string };

export const NO_DATA = 'エクスポートするデータがありません。';
export const NO_MATCH = '該当するデータがありません。';

// 区切り・引用符・改行を含む欄だけ引用符で囲む（pandas の to_csv と同じ）
function csvCell(value: string | number | null): string {
  if (value === null) return '';
  const s = String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Excel が文字化けせずに開けるよう BOM 付きの UTF-8 にする
function buildCsv(rows: readonly ExportRow[], cols: readonly Column[], filename: string): ExportFile {
  const lines = [cols.map((c) => csvCell(c.label)), ...rows.map((r) => cols.map((c) => csvCell(c.value(r))))];
  return {
    filename,
    contentType: 'text/csv; charset=utf-8',
    body: `﻿${lines.map((l) => l.join(',')).join('\r\n')}\r\n`,
  };
}

export const CSV_TYPES = {
  // 資金移動は印ではなく判定し直した組から選ぶ（exportCsv）
  transfers: { suffix: '資金移動', select: () => false, memo: false },
  flagged: { suffix: '付箋付き取引', select: (r: ExportRow) => r.isFlagged, memo: true },
  all: { suffix: '全取引', select: () => true, memo: false },
} as const;

export type CsvType = keyof typeof CSV_TYPES;
export const isCsvType = (value: string): value is CsvType => Object.hasOwn(CSV_TYPES, value);

// filter は資金移動と質問候補が使う（画面のタブと同じ絞り込み・並び）
export async function exportCsv(db: PrismaClient, caseId: bigint, type: CsvType, filter: TransactionFilter = {}): Promise<ExportResult> {
  const all = await loadRows(db, caseId);
  if (all.length === 0) return { ok: false, error: NO_DATA };
  const spec = CSV_TYPES[type];
  const rows =
    type === 'transfers'
      ? await transferRows(db, all, filter)
      : type === 'flagged'
        ? flaggedRows(all, filter)
        : all.filter(spec.select);
  if (rows.length === 0) return { ok: false, error: NO_MATCH };
  const filename = exportFileName([await caseName(db, caseId), spec.suffix], 'csv');
  return { ok: true, file: buildCsv(rows, columns({ memo: spec.memo, holder: hasHeirAccount(all) }), filename) };
}

// 質問候補タブと同じ: 摘要のキーワード（すべて含む）と並び（お客様への確認事項の書面も同じ並び）
export function flaggedRows(all: ExportRow[], filter: TransactionFilter): ExportRow[] {
  const kws = splitKeywords(filter.keyword ?? '');
  const rows = all.filter((r) => r.isFlagged && (kws.length === 0 || matchesAllKeywords(r.description, kws)));
  return sortTransactions(rows, parseSort(filter.sort));
}

async function transferRows(db: PrismaClient, all: ExportRow[], filter: TransactionFilter): Promise<ExportRow[]> {
  const byId = new Map(all.map((r) => [r.id, r]));
  return transferPairs(all, await getAppSettings(db), filter).flatMap((p) => [byId.get(p.source.id)!, byId.get(p.destination.id)!]);
}

// 絞り込み条件をファイル名に残す（Django 版の build_filtered_filename）。条件が無ければ「全取引」
export function filteredSubject(f: TransactionFilter): string {
  const parts: string[] = [];
  const head = (values: readonly string[] | undefined) => (values ?? []).slice(0, 2).join('-');
  if (f.bank?.length) parts.push(`銀行_${head(f.bank)}`);
  if (f.account?.length) parts.push(`口座_${head(f.account)}`);
  if (f.category?.length) parts.push(`分類${f.categoryMode === 'exclude' ? '除外' : ''}_${head(f.category)}`);
  if (f.keyword) parts.push(`検索_${[...f.keyword].slice(0, 10).join('')}`);
  if (f.description !== undefined) parts.push(`摘要_${[...f.description.trim()].slice(0, 10).join('') || 'なし'}`);
  if (f.dateFrom && f.dateFrom === f.dateTo) parts.push(`日付_${f.dateFrom}`);
  else if (f.dateFrom || f.dateTo) parts.push(`期間_${f.dateFrom ?? ''}〜${f.dateTo ?? ''}`);
  if (f.amountType === 'out' || f.amountType === 'in') parts.push(f.amountType === 'out' ? '出金' : '入金');
  // 0 円は「条件なし」と同じ扱い（Django 版と同じ）
  const min = parseAmountInput(f.amountMin) || null;
  const max = parseAmountInput(f.amountMax) || null;
  if (min && min === max) parts.push(`${min}円`);
  else if (min && max) parts.push(`${min}〜${max}円`);
  else if (min) parts.push(`${min}円以上`);
  else if (max) parts.push(`${max}円以下`);
  return parts.length ? `絞込 ${parts.join('-')}` : '全取引';
}

export async function exportFilteredCsv(db: PrismaClient, caseId: bigint, filter: TransactionFilter): Promise<ExportResult> {
  const rows = filterTransactions(await loadRows(db, caseId), filter);
  if (rows.length === 0) return { ok: false, error: NO_DATA };
  const filename = exportFileName([await caseName(db, caseId), filteredSubject(filter)], 'csv');
  return { ok: true, file: buildCsv(rows, columns({ memo: true, holder: hasHeirAccount(rows) }), filename) };
}

// ---------------------------------------------------------------------------
// スプレッドシート用 CSV（Google スプレッドシートに読み込んで Gemini などに分析させる前提）
//
// 見出し1行 + 1取引1行の平らな表にする。人が読む CSV との違い:
// - 日付は和暦ではなく ISO（`2025-04-01`）。和暦の文字列は表計算でも AI でも日付として扱えない
// - 口座は1列にまとめる（「どの口座か」を1つの値で数えられるように）
// - 画面では見えている「資金移動の組」「相続開始との前後」を列として持たせる。資金移動は
//   取込時の印ではなく画面と同じ判定し直し（絞り込みの外にいる相手とも組になる）
// - 合計行・結合セルは入れない（集計は読み込んだ側でやる）
// ---------------------------------------------------------------------------

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;

export function weekdayOf(iso: string | null): string | null {
  return iso ? WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()]! : null;
}

// 相続開始日から見た位置と、開始日までの日数（開始日より後は負）
export function relationToReference(date: string | null, referenceDate: string | null): { side: string | null; days: number | null } {
  if (!date || !referenceDate) return { side: null, days: null };
  const days = dayNumber(referenceDate) - dayNumber(date);
  return { side: days > 0 ? '前' : days === 0 ? '当日' : '後', days };
}

const mark = (on: boolean) => (on ? '○' : null);

export async function exportSheetCsv(db: PrismaClient, caseId: bigint, filter: TransactionFilter): Promise<ExportResult> {
  const all = await loadRows(db, caseId);
  const rows = filterTransactions(all, filter);
  if (rows.length === 0) return { ok: false, error: NO_DATA };

  const c = await db.case.findUniqueOrThrow({ where: { id: caseId }, select: { name: true, referenceDate: true } });
  const referenceDate = toDateString(c.referenceDate);
  const transferIds = new Set(transferPairs(all, await getAppSettings(db)).flatMap((p) => [p.source.id, p.destination.id]));
  const relation = (r: ExportRow) => relationToReference(r.date, referenceDate);

  const cols: Column[] = [
    { label: '日付', value: (r) => r.date },
    { label: '曜日', value: (r) => weekdayOf(r.date) },
    { label: '口座', value: (r) => [r.bankName, r.branchName, r.accountType, r.accountNumber].filter(Boolean).join(' ') || null },
    ...(hasHeirAccount(all) ? [COLUMNS.holder] : []),
    COLUMNS.description,
    COLUMNS.amountOut,
    COLUMNS.amountIn,
    COLUMNS.balance,
    COLUMNS.category,
    { label: '付箋', value: (r) => mark(r.isFlagged) },
    { label: '資金移動', value: (r) => mark(transferIds.has(r.id)) },
    { label: '相続開始との関係', value: (r) => relation(r).side },
    { label: '相続開始までの日数', value: (r) => relation(r).days },
    { label: '年月', value: (r) => r.date?.slice(0, 7) ?? null },
    COLUMNS.memo,
  ];
  const filename = exportFileName([c.name, 'スプレッドシート用', filteredSubject(filter)], 'csv');
  return { ok: true, file: buildCsv(rows, cols, filename) };
}

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const AMOUNT_FORMAT = '#,##0';

// A4 縦・横幅を1ページに収める（縦は何ページでも）
const A4_FIT_WIDTH: Partial<ExcelJS.PageSetup> = {
  paperSize: 9,
  orientation: 'portrait',
  fitToPage: true,
  fitToWidth: 1,
  fitToHeight: 0,
};

const FULLWIDTH_FOR: Record<string, string> = { '\\': '＼', '/': '／', '?': '？', '*': '＊', ':': '：', '[': '［', ']': '］' };

// Excel のシート名の決まり: 31文字まで・`\ / ? * : [ ]` は使えない・前後に `'` を置けない・
// 大文字小文字を区別せず重複できない・`History` は予約語
export function sheetName(name: string, used: Set<string>): string {
  const base = [...name.replace(/[\\/?*:[\]]/g, (ch) => FULLWIDTH_FOR[ch]!).replace(/^'+|'+$/g, '')].join('') || '無題';
  const fit = (s: string, suffix = '') => [...s].slice(0, 31 - suffix.length).join('') + suffix;
  let candidate = fit(base);
  for (let i = 2; used.has(candidate.toLowerCase()); i++) candidate = fit(base, `(${i})`);
  used.add(candidate.toLowerCase());
  return candidate;
}

// 多額取引のシート名。万で割り切れれば「50万円以上」、でなければ「15,000円以上」
export function largeAmountLabel(threshold: number): string {
  return threshold > 0 && threshold % 10000 === 0
    ? `${threshold / 10000}万円以上`
    : `${threshold.toLocaleString('ja-JP')}円以上`;
}

// Excel の空のセル。openpyxl は空文字を渡しても空のセルとして書くので（Django と同じ中身にする）、
// 空文字はここで落とす。Excel の画面では同じに見えるが、空文字は「空ではない文字列」として
// ファイルに残るので、読み取る側（pandas・他の表計算）では別物になる
export const blankToNull = <T>(v: T): T | null => (v === '' ? null : v);

function addTransactionSheet(
  wb: ExcelJS.Workbook,
  used: Set<string>,
  title: string,
  rows: readonly ExportRow[],
  cols: readonly Column[],
  tabColor?: string,
) {
  const ws = wb.addWorksheet(sheetName(title, used), {
    pageSetup: A4_FIT_WIDTH,
    ...(tabColor ? { properties: { tabColor: { argb: `FF${tabColor}` } } } : {}),
  });
  ws.addRow(cols.map((c) => c.label));
  for (const r of rows) ws.addRow(cols.map((c) => blankToNull(c.value(r))));
  cols.forEach((c, i) => {
    if (!c.amount) return;
    ws.getColumn(i + 1).eachCell((cell, rowNumber) => {
      if (rowNumber > 1) cell.numFmt = AMOUNT_FORMAT;
    });
  });
}

export async function xlsxFile(wb: ExcelJS.Workbook, filename: string): Promise<ExportFile> {
  return { filename, contentType: XLSX_TYPE, body: new Uint8Array(await wb.xlsx.writeBuffer()) };
}

// 分類ごとに1シート → 多額取引 → 付箋付き。残高の列は入れない
export async function exportCategoryXlsx(db: PrismaClient, caseId: bigint): Promise<ExportResult> {
  const rows = await loadRows(db, caseId);
  if (rows.length === 0) return { ok: false, error: NO_DATA };
  const { largeAmountThreshold: threshold } = await getAppSettings(db);

  const wb = new ExcelJS.Workbook();
  const used = new Set(['history']);
  const holder = hasHeirAccount(rows);
  const cols = columns({ balance: false, holder });
  for (const category of sortCategories(rows.map((r) => r.category))) {
    addTransactionSheet(wb, used, category, rows.filter((r) => r.category === category), cols);
  }
  const large = rows.filter((r) => r.amountOut >= threshold || r.amountIn >= threshold);
  if (large.length) addTransactionSheet(wb, used, largeAmountLabel(threshold), large, cols, 'DC3545');
  const flagged = rows.filter((r) => r.isFlagged);
  if (flagged.length) addTransactionSheet(wb, used, '付箋付き', flagged, columns({ memo: true, balance: false, holder }), 'FF8C00');

  // 基準日のある案件だけ、相続税の検討（概要タブと同じ集計）を末尾に足す
  const c = await db.case.findUniqueOrThrow({ where: { id: caseId }, select: { name: true, referenceDate: true } });
  const review = await buildInheritanceReview(db, rows, toDateString(c.referenceDate));
  if (review) {
    const addSheet = (title: string, tabColor: string) =>
      wb.addWorksheet(sheetName(title, used), { pageSetup: A4_FIT_WIDTH, properties: { tabColor: { argb: `FF${tabColor}` } } });
    addInheritanceReviewSheets(addSheet, review, threshold);
  }

  return { ok: true, file: await xlsxFile(wb, exportFileName([c.name, '分類別取引'], 'xlsx')) };
}

const FONT = '游ゴシック';
const SLATE_900 = 'FF0F172A';

// 月ごとの出金・入金の表（相続開始日のある案件はその月から後を入れない）。取引が無くても見出しだけ出す
export async function exportMonthlyXlsx(db: PrismaClient, caseId: bigint): Promise<ExportFile> {
  const c = await db.case.findUniqueOrThrow({ where: { id: caseId }, select: { name: true, referenceDate: true } });
  const referenceDate = toDateString(c.referenceDate);
  const months = monthlyCashflow(await loadRows(db, caseId), referenceDate);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('月次入出金', {
    pageSetup: A4_FIT_WIDTH,
    views: [{ state: 'frozen', ySplit: 5, showGridLines: false }],
  });
  ws.columns = [{ width: 14 }, { width: 18 }, { width: 18 }];

  ws.mergeCells('A1:C1');
  const title = ws.getCell('A1');
  title.value = '月次入出金';
  title.font = { name: FONT, size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
  title.alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(1).height = 28;

  const info: [string, string][] = [
    ['お客様名', c.name],
    ['表示条件', referenceDate ? `相続開始月（${warekiMonthShort(referenceDate)}）以降を除外` : '全期間'],
  ];
  info.forEach(([label, value], i) => {
    const row = ws.getRow(i + 2);
    row.getCell(1).value = label;
    row.getCell(1).font = { name: FONT, bold: true, color: { argb: 'FF475569' } };
    row.getCell(2).value = value;
    row.getCell(2).font = { name: FONT, color: { argb: SLATE_900 } };
  });

  const HEADER_ROW = 5;
  const header = ws.getRow(HEADER_ROW);
  header.values = ['月', '出金', '入金'];
  header.eachCell((cell) => {
    cell.font = { name: FONT, bold: true, color: { argb: SLATE_900 } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF94A3B8' } } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  months.forEach((m, i) => {
    const row = ws.getRow(HEADER_ROW + 1 + i);
    row.values = [warekiMonthShort(m.month), m.totalOut, m.totalIn];
    for (const col of [2, 3]) {
      row.getCell(col).numFmt = AMOUNT_FORMAT;
      row.getCell(col).alignment = { horizontal: 'right' };
    }
  });
  if (months.length) ws.autoFilter = `A${HEADER_ROW}:C${HEADER_ROW + months.length}`;

  return xlsxFile(wb, exportFileName([c.name, '月次入出金'], 'xlsx'));
}
