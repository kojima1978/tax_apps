// 取引の読み書き・まとめての削除・一括置換・ID 範囲の削除と復元
// （Django: api-get/create/delete-transaction・api-toggle-flag・api-delete-unclassified・
//   api-field-values・api-range-delete-preview と、分析画面の update_transaction / update_memo /
//   delete_account / delete_duplicates / bulk_replace_field / delete_by_range / restore_range_backup）

import type { PrismaClient } from '@prisma/client';
import { parseId } from '../json.js';
import { optionalText, parseIdList } from '../input.js';
import { toIsoDate } from '../lib/dates.js';
import {
  deleteByIds,
  deleteByPeriod,
  deleteByRange,
  latestDeletionBackup,
  previewDeleteByPeriod,
  previewDeleteByRange,
  restoreDeletionBackup,
  type Period,
} from '../services/rangeDelete.js';
import {
  REPLACEABLE_FIELDS,
  bulkReplaceField,
  createTransaction,
  deleteAccountTransactions,
  deleteTransaction,
  fieldValues,
  getTransaction,
  isReplaceableField,
  setFlags,
  toggleFlag,
  updateAccountHolder,
  updateMemo,
  updateTransaction,
  validateReplace,
} from '../services/transactions.js';
import { loadRows } from '../services/exports.js';
import { filterTransactions } from '../lib/aggregate.js';
import { applyMemoDrafts, questionSheet } from '../services/questions.js';
import { filterFromQuery } from '../filterQuery.js';
import { HOLDER_ROLE_LABEL, validateHolder } from '../lib/holder.js';
import { fail, ok, readBody, type CaseRouter } from './common.js';

const TX_NOT_FOUND = '取引が見つかりません';

// ID 範囲の端。Django の int() と同じく符号付きの整数を受ける（0 や負は何にも当たらないだけ）
function parseRangeEnd(value: unknown): number | null {
  const s = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^[+-]?\d{1,15}$/.test(s)) return null;
  return Number(s);
}

// 'YYYY-MM-DD' で、実在する日付だけ
function isIsoDate(value: unknown): value is string {
  const m = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  return !!m && toIsoDate(Number(m[1]), Number(m[2]), Number(m[3])) === value;
}

// 口座と期間の指定。口座が空ならすべての口座。日付は両方要る（片方だけだと思わぬ量を消しかねない）
function parsePeriod(accountId: unknown, dateFrom: unknown, dateTo: unknown): Period | null {
  const id = accountId === undefined || accountId === null || accountId === '' ? null : parseId(accountId);
  if (id === null && accountId) return null;
  if (!isIsoDate(dateFrom) || !isIsoDate(dateTo)) return null;
  return dateFrom <= dateTo ? { accountId: id, dateFrom, dateTo } : { accountId: id, dateFrom: dateTo, dateTo: dateFrom };
}
const PERIOD_ERROR = '口座と期間（から・まで）を正しく指定してください。';
const COUNT_CHANGED = '削除対象の件数が変わりました。プレビューを更新してから再実行してください。';
const RESTORABLE = '「データクレンジング」の「範囲削除・復元」から戻せます。';

export function transactionRoutes(r: CaseRouter, db: PrismaClient) {
  // お客様への確認事項の書面（質問候補タブと同じ絞り込み・並び。メモのある取引だけ）
  r.get('/:caseId/questions', async (c) =>
    ok(c, { sheet: await questionSheet(db, c.get('caseId'), filterFromQuery(new URL(c.req.url).searchParams)) }),
  );

  // 質問文の下書きをメモへ入れる。メモが空の質問候補にしか入らない
  r.post('/:caseId/memo-drafts', async (c) => {
    const ids = parseIdList((await readBody(c)).ids);
    if (!ids || ids.length === 0) return fail(c, '対象の取引がありません');
    const saved = await applyMemoDrafts(db, c.get('caseId'), ids);
    return ok(c, { savedCount: saved, message: saved ? `${saved}件のメモに下書きを入れました。` : '下書きを入れるメモはありませんでした（すでに書いてあります）。' });
  });

  r.post('/:caseId/transactions', async (c) => {
    const result = await createTransaction(db, c.get('caseId'), await readBody(c));
    if (!result.ok) return fail(c, result.error, result.status);
    return ok(c, { transaction: result.transaction, message: '取引を追加しました' });
  });

  // 取引一覧の条件に合う全件の ID（「条件に合う全◯件を選択」用。/:txId より先に置く）
  r.get('/:caseId/transactions/ids', async (c) => {
    const filter = filterFromQuery(new URL(c.req.url).searchParams);
    const rows = filterTransactions(await loadRows(db, c.get('caseId')), filter);
    return ok(c, { ids: rows.map((t) => t.id) });
  });

  r.get('/:caseId/transactions/:txId', async (c) => {
    const txId = parseId(c.req.param('txId'));
    const tx = txId && (await getTransaction(db, c.get('caseId'), txId));
    if (!tx) return fail(c, TX_NOT_FOUND, 404);
    return ok(c, { transaction: tx });
  });

  r.patch('/:caseId/transactions/:txId', async (c) => {
    const txId = parseId(c.req.param('txId'));
    if (!txId) return fail(c, TX_NOT_FOUND, 404);
    const result = await updateTransaction(db, c.get('caseId'), txId, await readBody(c));
    if (!result.ok) return fail(c, result.error, result.status);
    return ok(c, { transaction: result.transaction, message: '取引データを更新しました。' });
  });

  r.delete('/:caseId/transactions/:txId', async (c) => {
    const txId = parseId(c.req.param('txId'));
    if (!txId || !(await deleteTransaction(db, c.get('caseId'), txId))) return fail(c, TX_NOT_FOUND, 404);
    return ok(c, { message: '取引を削除しました' });
  });

  r.post('/:caseId/transactions/:txId/flag', async (c) => {
    const txId = parseId(c.req.param('txId'));
    const state = txId ? await toggleFlag(db, c.get('caseId'), txId) : null;
    if (state === null) return fail(c, TX_NOT_FOUND, 404);
    return ok(c, { isFlagged: state, message: state ? '付箋を追加しました' : '付箋を外しました' });
  });

  // まとめて付箋（{ ids, flagged }）。すでにその状態の取引は数えない
  r.post('/:caseId/transactions/flag-many', async (c) => {
    const body = await readBody(c);
    const ids = parseIdList(body.ids);
    if (!ids || ids.length === 0) return fail(c, '取引が選択されていません');
    if (typeof body.flagged !== 'boolean') return fail(c, '付箋を付けるか外すかを指定してください');
    const count = await setFlags(db, c.get('caseId'), ids, body.flagged);
    const verb = body.flagged ? '付けました' : '外しました';
    return ok(c, { count, message: count ? `${count}件に付箋を${verb}` : body.flagged ? 'すべて付箋が付いています' : '付箋の付いた取引はありませんでした' });
  });

  r.put('/:caseId/transactions/:txId/memo', async (c) => {
    const txId = parseId(c.req.param('txId'));
    const memo = optionalText((await readBody(c)).memo);
    if (!txId || !(await updateMemo(db, c.get('caseId'), txId, memo))) return fail(c, TX_NOT_FOUND, 404);
    return ok(c, { memo: memo ?? '', message: 'メモを更新しました。' });
  });

  r.post('/:caseId/transactions/delete-unclassified', async (c) => {
    const raw = (await readBody(c)).ids;
    if (!Array.isArray(raw) || raw.length === 0) return fail(c, '削除する未分類取引が選択されていません');
    const ids = parseIdList(raw);
    if (!ids) return fail(c, '取引IDが正しくありません');
    const deletedIds = await deleteByIds(db, c.get('caseId'), ids, { onlyUnclassified: true });
    const count = deletedIds.length;
    if (count === 0) return fail(c, '削除できる未分類取引がありませんでした', 404);
    return ok(c, { count, deletedIds, message: `${count}件の未分類取引を削除しました。${RESTORABLE}` });
  });

  r.post('/:caseId/transactions/delete-duplicates', async (c) => {
    const ids = parseIdList((await readBody(c)).ids);
    if (!ids) return fail(c, '取引IDが正しくありません');
    const count = (await deleteByIds(db, c.get('caseId'), ids)).length;
    if (count === 0) return fail(c, '削除対象が選択されていません。');
    return ok(c, { count, message: `${count}件の重複データを削除しました。${RESTORABLE}` });
  });

  // 取引一覧で選んだ行（「条件に合う全件」も含む）の削除
  r.post('/:caseId/transactions/delete-many', async (c) => {
    const ids = parseIdList((await readBody(c)).ids);
    if (!ids || ids.length === 0) return fail(c, '取引が選択されていません');
    const count = (await deleteByIds(db, c.get('caseId'), ids)).length;
    if (count === 0) return fail(c, '削除できる取引がありませんでした', 404);
    return ok(c, { count, message: `${count}件の取引を削除しました。${RESTORABLE}` });
  });

  // 口座ごと消す（取引も）。口座は主キーで指す ── 口座番号は案件の中でも重なりうるので、
  // 番号で指すと別の銀行の口座を消しかねない
  r.post('/:caseId/accounts/delete', async (c) => {
    const accountId = parseId((await readBody(c)).accountId);
    if (accountId === null) return fail(c, '口座が指定されていません');
    const deleted = await deleteAccountTransactions(db, c.get('caseId'), accountId);
    if (!deleted) return fail(c, '口座が見つかりません');
    return ok(c, {
      count: deleted.count,
      message: `口座: ${deleted.label} のデータ（${deleted.count}件）を削除しました。`,
    });
  });

  // 口座の名義（被相続人／相続人と氏名）。相続人の口座は氏名が必須
  r.put('/:caseId/accounts/:accountId/holder', async (c) => {
    const accountId = parseId(c.req.param('accountId'));
    if (accountId === null) return fail(c, '口座が見つかりません', 404);
    const body = await readBody(c);
    const v = validateHolder(body.holderRole, body.holder);
    if (!v.ok) return fail(c, v.error);
    const updated = await updateAccountHolder(db, c.get('caseId'), accountId, v.role, v.holder);
    if (!updated) return fail(c, '口座が見つかりません', 404);
    return ok(c, {
      holderRole: v.role,
      holder: v.holder,
      message: `口座: ${updated.label} の名義を「${HOLDER_ROLE_LABEL[v.role]}${v.holder ? `　${v.holder}` : ''}」にしました。`,
    });
  });

  r.get('/:caseId/field-values', async (c) => {
    const field = c.req.query('field') ?? '';
    if (!field) return fail(c, 'フィールド名が指定されていません');
    // Django は対象外の名前に空の一覧を返していた
    const values = isReplaceableField(field) ? await fieldValues(db, c.get('caseId'), field) : [];
    return ok(c, { values });
  });

  r.post('/:caseId/bulk-replace', async (c) => {
    const body = await readBody(c);
    const oldValue = typeof body.oldValue === 'string' ? body.oldValue.trim() : '';
    const newValue = typeof body.newValue === 'string' ? body.newValue.trim() : '';
    const error = validateReplace(body.field, oldValue, newValue);
    if (error || !isReplaceableField(body.field)) return fail(c, error ?? '不正なフィールドが指定されました。');
    const count = await bulkReplaceField(db, c.get('caseId'), body.field, oldValue, newValue);
    if (count === 0) return fail(c, '該当するデータがありませんでした。', 404);
    const label = REPLACEABLE_FIELDS[body.field];
    return ok(c, { count, message: `${label}「${oldValue}」を「${newValue}」に置換しました（${count}件）。` });
  });

  // --- 口座と期間（または ID の範囲）での削除と復元 ---

  r.get('/:caseId/period-delete/preview', async (c) => {
    const period = parsePeriod(c.req.query('accountId'), c.req.query('dateFrom'), c.req.query('dateTo'));
    if (!period) return fail(c, PERIOD_ERROR);
    return ok(c, await previewDeleteByPeriod(db, c.get('caseId'), period));
  });

  r.post('/:caseId/period-delete', async (c) => {
    const body = await readBody(c);
    const period = parsePeriod(body.accountId, body.dateFrom, body.dateTo);
    const expected = parseRangeEnd(body.expectedCount);
    if (!period || expected === null) return fail(c, PERIOD_ERROR);
    if (String(body.confirmation ?? '').trim() !== '削除') return fail(c, '確認欄に「削除」と入力してください。');
    const count = await deleteByPeriod(db, c.get('caseId'), period, expected);
    if (count === null) return fail(c, COUNT_CHANGED, 409);
    if (count === 0) return fail(c, '指定した口座と期間に取引がありませんでした。', 404);
    return ok(c, { count, message: `${count}件を削除しました。この画面の「復元する」で戻せます。` });
  });

  r.get('/:caseId/range-delete/preview', async (c) => {
    const start = parseRangeEnd(c.req.query('startId'));
    const end = parseRangeEnd(c.req.query('endId'));
    if (start === null || end === null) return fail(c, '開始IDと終了IDを整数で入力してください。');
    return ok(c, await previewDeleteByRange(db, c.get('caseId'), start, end));
  });

  // 画面で見た件数（expectedCount）と今の件数が違えば消さない。見てから消すまでの間に
  // 取り込みなどで範囲の中身が変わっていたら、見ていない行まで消すことになるため。
  r.post('/:caseId/range-delete', async (c) => {
    const body = await readBody(c);
    const start = parseRangeEnd(body.startId);
    const end = parseRangeEnd(body.endId);
    const expected = parseRangeEnd(body.expectedCount);
    if (start === null || end === null || expected === null) return fail(c, 'IDは整数で入力してください。');
    if (String(body.confirmation ?? '').trim() !== '削除') return fail(c, '確認欄に「削除」と入力してください。');
    const caseId = c.get('caseId');
    const preview = await previewDeleteByRange(db, caseId, start, end, 0);
    if (preview.count !== expected) {
      return fail(c, COUNT_CHANGED, 409);
    }
    const count = await deleteByRange(db, caseId, start, end);
    if (count === 0) return fail(c, '指定した範囲に削除対象の取引がありませんでした。', 404);
    return ok(c, {
      count,
      message: `ID ${preview.startId}〜${preview.endId} の範囲で ${count}件を削除しました。バックアップから復元できます。`,
    });
  });

  r.get('/:caseId/range-delete/backup', async (c) => ok(c, { backup: await latestDeletionBackup(db, c.get('caseId')) }));

  r.post('/:caseId/range-delete/restore', async (c) => {
    const backupId = parseId((await readBody(c)).backupId);
    if (!backupId) return fail(c, 'バックアップ情報が正しくありません。');
    const [restored, skipped] = await restoreDeletionBackup(db, c.get('caseId'), backupId);
    if (restored === 0) return fail(c, '復元できる取引がありませんでした。', 404);
    const message = `${restored}件の取引を復元しました。` + (skipped ? ` IDが重複した${skipped}件は復元していません。` : '');
    return ok(c, { restored, skipped, message });
  });
}
