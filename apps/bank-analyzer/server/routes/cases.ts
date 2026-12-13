// 案件（Django: case-list / case-create / case-update / case-delete / api-update-case-name / api-reference-date）

import type { PrismaClient } from '@prisma/client';
import { parseId } from '../json.js';
import { parseDateValue } from '../input.js';
import { createCase, deleteCase, getCase, listCases, parseAssignee, renameCase, setAssignee, setReferenceDate } from '../services/cases.js';
import { CASE_NOT_FOUND, fail, ok, readBody, type CaseRouter } from './common.js';
import { getQuestionTemplates, saveQuestionTemplates } from '../services/settings.js';

export function caseRoutes(r: CaseRouter, db: PrismaClient) {
  r.get('/:caseId/question-templates', async (c) => ok(c, {
    questionTemplates: await getQuestionTemplates(db, c.get('caseId')),
    baseTemplates: await getQuestionTemplates(db),
  }));
  r.put('/:caseId/question-templates', async (c) => {
    const result = await saveQuestionTemplates(db, await readBody(c), c.get('caseId'));
    if (!result.ok) return c.json({ success: false, error: '入力内容を確認してください', errors: result.errors }, 400);
    return ok(c, { questionTemplates: result.templates, message: 'この案件の質問文の下書きを保存しました。' });
  });
  // 一覧は配列のまま返す（画面の既存の読み口）
  r.get('/', async (c) => c.json(await listCases(db)));

  r.post('/', async (c) => {
    const body = await readBody(c);
    const result = await createCase(db, body.name, body.assignee);
    if (!result.ok) return fail(c, result.error);
    return ok(c, { case: result.value, message: '案件を作成しました。' });
  });

  r.get('/:caseId', async (c) => {
    const caseId = parseId(c.req.param('caseId'));
    const found = caseId && (await getCase(db, caseId));
    if (!found) return fail(c, CASE_NOT_FOUND, 404);
    return ok(c, { case: found });
  });

  // 案件名の変更（一覧の編集と、分析画面のお客様名の両方）
  r.patch('/:caseId', async (c) => {
    const caseId = parseId(c.req.param('caseId'));
    const result = caseId && (await renameCase(db, caseId, (await readBody(c)).name));
    if (!result) return fail(c, CASE_NOT_FOUND, 404);
    if (!result.ok) return fail(c, result.error);
    return ok(c, { name: result.value, message: 'お客様名を更新しました' });
  });

  r.delete('/:caseId', async (c) => {
    const caseId = parseId(c.req.param('caseId'));
    if (!caseId || !(await deleteCase(db, caseId))) return fail(c, CASE_NOT_FOUND, 404);
    return ok(c, { message: '案件を削除しました。' });
  });

  r.put('/:caseId/reference-date', async (c) => {
    const date = parseDateValue((await readBody(c)).referenceDate);
    if (!date.ok) return fail(c, date.error);
    await setReferenceDate(db, c.get('caseId'), date.value);
    const referenceDate = date.value ? date.value.toISOString().slice(0, 10) : null;
    return ok(c, { referenceDate, message: referenceDate ? '基準日を更新しました' : '基準日をクリアしました' });
  });

  // 担当者（社員台帳の ID と名前の写し）。{ staffId: null } で外す
  r.put('/:caseId/assignee', async (c) => {
    const assignee = parseAssignee(await readBody(c));
    if (!assignee.ok) return fail(c, assignee.error);
    await setAssignee(db, c.get('caseId'), assignee.value);
    return ok(c, { assignee: assignee.value, message: assignee.value ? '担当者を設定しました' : '担当者を外しました' });
  });
}
