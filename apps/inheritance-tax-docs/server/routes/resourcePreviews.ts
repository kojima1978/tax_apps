import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { readResourceSnapshot } from '../db.js';
import { convertOfficePreview, IMAGE_TYPES, OFFICE_EXTENSIONS, readStrategyWorkbook } from '../resourcePreview.js';

export function createResourcePreviewsRouter(uploadsDir: string, converterUrl = process.env.PREVIEW_CONVERTER_URL ?? 'http://document-converter:3000'): Router {
  const router = Router();
  const root = path.resolve(uploadsDir);
  const cacheDir = path.join(root, '.preview-cache');
  router.get('/:id/preview', async (req, res, next) => {
    res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    const resource = readResourceSnapshot(String(req.params.id));
    const filename = resource?.filename;
    if (!resource || resource.deleted_at || !filename || filename.startsWith('.') || filename !== path.basename(filename)) {
      res.status(404).json({ error: '資料が見つかりません。参考資料の一覧を更新してください。' }); return;
    }
    const source = path.resolve(root, filename);
    if (path.dirname(source) !== root) { res.sendStatus(404); return; }
    try {
      const stat = await fs.stat(source);
      if (!stat.isFile() || stat.size > 50 * 1024 * 1024) { res.status(413).json({ error: 'プレビューできるファイルは50MB以下です。' }); return; }
    } catch { res.status(404).json({ error: '元のファイルが見つかりません。' }); return; }
    const ext = path.extname(filename).toLowerCase();
    try {
      if (ext === '.xlsx') {
        const strategy = await readStrategyWorkbook(source).catch(() => null);
        if (strategy) { res.json({ kind: 'strategy', document: strategy }); return; }
      }
      let output = source;
      const mime = IMAGE_TYPES[ext] ?? 'application/pdf';
      if (OFFICE_EXTENSIONS.has(ext)) output = await convertOfficePreview(source, cacheDir, converterUrl);
      else if (ext !== '.pdf' && !IMAGE_TYPES[ext]) {
        res.status(415).json({ error: 'この形式は表示・印刷に対応していません。ダウンロードして開いてください。' }); return;
      }
      // 変換中に削除・差し替えられた資料や、そのキャッシュを公開しない。
      const current = readResourceSnapshot(resource.id);
      if (!current || current.deleted_at || current.filename !== filename) { res.status(404).json({ error: '資料が更新されました。一覧から開き直してください。' }); return; }
      res.type(mime).set('Content-Disposition', 'inline');
      // 非公開の.cacheディレクトリは、この有効資料チェックを通った要求にだけ配信する。
      res.sendFile(output, { dotfiles: 'allow' }, (error) => { if (error) next(error); });
    } catch (error) {
      res.status(503).json({ error: error instanceof Error && !error.message.includes('fetch') ? error.message : '印刷用資料を準備できませんでした。再試行するか、ダウンロードをご利用ください。' });
    }
  });
  return router;
}
