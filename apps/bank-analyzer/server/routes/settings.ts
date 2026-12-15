// 全体の設定画面（Django: settings_view と _handle_settings_bulk_pattern_changes）。中身は services/settings.ts
//
// Django 版との違い:
// - 入力の誤りは画面の再描画ではなく 400 と欄ごとのメッセージ（errors）で返す
// - 一括変更はまとめて1回の取引で保存する（Django は設定ファイルを読んでから書くまでの間に
//   別の保存が入ると、どちらかの変更が消えた）
// - キーワードの前後の空白は落とし、古いカテゴリー名は今の名前へ寄せる（分析画面の追加と同じ扱い）

import { Hono } from 'hono';
import type { PrismaClient } from '@prisma/client';
import { isRecord } from '../input.js';
import {
  applyGlobalPatternChanges,
  getAppSettings,
  getGlobalPatterns,
  getQuestionTemplates,
  patternList,
  saveAnalysisParams,
  saveQuestionTemplates,
} from '../services/settings.js';
import { fail, ok, readBody } from './common.js';
import { aiReviewGroups, automaticSources, changeReview, ReviewConflict } from '../services/aiReview.js';
import { currentOcrPrompt, getAiPromptHistory, saveAiPromptVersion } from '../services/ocrPrompt.js';
import { STANDARD_CATEGORIES } from '../lib/categories.js';

// /cases の下に置かないのは、案件を探すミドルウェア（'/:caseId/*'）が当たるため（backupImportRouter と同じ）
export function settingsRouter(db: PrismaClient) {
  const r = new Hono();

  r.get('/ai-review/history', async (c) => {
    const onlyAi = c.req.query('scope') !== 'unclassified';
    const changes = await db.classificationChange.findMany({
      where: {
        ...(onlyAi ? { transaction: { aiCategory: { not: null } } } : { oldCategory: '未分類' }),
        source: { notIn: automaticSources },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { transactionIdentifier: true, transactionDescription: true, oldCategory: true, newCategory: true,
        createdAt: true, revertedAt: true, source: true, transaction: { select: { aiCategory: true } } },
    });
    return ok(c, { changes: changes.map(({ transactionIdentifier, transaction, ...change }) =>
      ({ ...change, id: String(transactionIdentifier), original: transaction?.aiCategory ?? '' })) });
  });

  r.get('/ai-review', async (c) => {
    const [{ groups, unresolved }, history, patterns] = await Promise.all([
      aiReviewGroups(db), getAiPromptHistory(db, 'classification'), getGlobalPatterns(db),
    ]);
    return ok(c, {
      groups: groups.map(({ ids: _ids, fingerprint: _fingerprint, ...group }) => group),
      unresolved, current: currentOcrPrompt(history),
      categories: [...new Set([...STANDARD_CATEGORIES, ...patterns.keys()])],
    });
  });

  r.post('/ai-review', async (c) => {
    const { keys, action, rules, version } = await readBody(c);
    if (!Array.isArray(keys) || !keys.length || !keys.every(k => typeof k === 'string')) return fail(c, '候補を選択してください。');
    try {
      if (action === 'save') {
        if (typeof rules !== 'string' || !rules.trim() || rules.trim().length > 20000) return fail(c, 'ルールは1〜20,000文字で入力してください。');
        await saveAiPromptVersion(db, 'classification', rules, 'AI分類の改善から保存', async (tx, current) => {
          if (current !== version) throw new ReviewConflict();
          await changeReview(tx, keys, 'applied');
        });
      } else if (action === 'hold' || action === 'ignored' || action === 'new') {
        await db.$transaction(tx => changeReview(tx, keys, action), { isolationLevel: 'RepeatableRead' });
      } else return fail(c, '操作を確認してください。');
      return ok(c);
    } catch (err) {
      if (err instanceof ReviewConflict || (isRecord(err) && err.code === 'P2034')) {
        return fail(c, '候補またはルールが更新されています。再読み込みして確認してください。', 409);
      }
      throw err;
    }
  });

  r.get('/', async (c) => {
    const [settings, patterns, questionTemplates] = await Promise.all([getAppSettings(db), getGlobalPatterns(db), getQuestionTemplates(db)]);
    return ok(c, { settings, patterns: patternList(patterns), questionTemplates });
  });

  r.put('/analysis', async (c) => {
    const body = await readBody(c);
    const result = await saveAnalysisParams(db, {
      largeAmountThreshold: body.largeAmountThreshold,
      transferDaysWindow: body.transferDaysWindow,
      transferTolerance: body.transferTolerance,
      transferDateMode: body.transferDateMode,
      giftThreshold: body.giftThreshold,
      preDeathMonths: body.preDeathMonths,
      fuzzyEnabled: body.fuzzyEnabled,
      fuzzyThreshold: body.fuzzyThreshold,
    });
    if (!result.ok) return c.json({ success: false, error: '入力内容を確認してください', errors: result.errors }, 400);
    return ok(c, { settings: result.settings, message: '分析パラメータを保存しました。' });
  });

  // お客様への確認事項の、質問文の下書き。空で送った欄は既定の文へ戻る
  r.put('/question-templates', async (c) => {
    const result = await saveQuestionTemplates(db, await readBody(c));
    if (!result.ok) return c.json({ success: false, error: '入力内容を確認してください', errors: result.errors }, 400);
    return ok(c, { questionTemplates: result.templates, message: '質問文の下書きを保存しました。' });
  });

  r.post('/patterns/bulk', async (c) => {
    const changes = (await readBody(c)).changes;
    if (!Array.isArray(changes) || changes.length === 0) return fail(c, '変更がありません');
    return ok(c, { savedCount: await applyGlobalPatternChanges(db, changes.filter(isRecord)) });
  });

  return r;
}
