import { Router } from 'express';
import { getDb } from '../db.js';
import { GUIDELINE_DEFAULT, type GuidelineBlock } from '../../src/constants/guideline.js';

type GuidelineRow = { payload_json: string; version: number };

export function createGuidelineRouter(): Router {
  const router = Router();
  const read = () => getDb().prepare('SELECT payload_json, version FROM inheritance_guideline WHERE id = 1').get() as GuidelineRow | undefined;

  router.get('/', (_req, res) => {
    const row = read();
    res.json({ blocks: row ? JSON.parse(row.payload_json) : GUIDELINE_DEFAULT, version: row?.version ?? 0 });
  });

  router.put('/', (req, res) => {
    const { blocks, version } = req.body ?? {};
    if (!Number.isInteger(version) || !Array.isArray(blocks) || blocks.length !== GUIDELINE_DEFAULT.length ||
      !blocks.every((block: GuidelineBlock, index: number) => block?.kind === GUIDELINE_DEFAULT[index].kind &&
        typeof block.text === 'string' && block.text.trim().length > 0 && block.text.length <= 3000)) {
      res.status(400).json({ error: 'すべての欄を入力してください（各欄3000文字以内）。' });
      return;
    }
    const payload = JSON.stringify(blocks.map(({ kind, text }: GuidelineBlock) => ({ kind, text })));
    const db = getDb();
    const saved = db.transaction(() => {
      const current = read();
      if ((current?.version ?? 0) !== version) return false;
      db.prepare(`INSERT INTO inheritance_guideline (id, payload_json, version) VALUES (1, ?, ?)
        ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, version = excluded.version`).run(payload, version + 1);
      return true;
    })();
    if (!saved) { res.status(409).json({ error: '別の画面で更新されています。編集内容を控えてから、ページを再読み込みしてください。' }); return; }
    res.json({ version: version + 1 });
  });

  return router;
}
