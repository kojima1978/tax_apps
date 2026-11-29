import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, openAsBlob } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createWriteStream } from 'node:fs';
import XLSX from 'xlsx-js-style';
import { STRATEGY_HEADERS, type StrategyRow } from '../src/constants/strategyTable.js';

export const OFFICE_EXTENSIONS = new Set(['.xlsx', '.xls', '.docx', '.doc', '.pptx', '.ppt', '.csv', '.txt']);
export const IMAGE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
const inFlight = new Map<string, Promise<string>>();

/** アプリ製Excelの実際のセルを原稿として読む。Excelで編集された内容も反映する。 */
export async function readStrategyWorkbook(filename: string) {
  if (path.extname(filename).toLowerCase() !== '.xlsx') return null;
  // アプリ製の小さな表だけを読み戻し、大きな一般Excelは専用コンテナへ送る。
  if ((await fs.stat(filename)).size > 1024 * 1024) return null;
  const bytes = await fs.readFile(filename);
  const book = XLSX.read(bytes, { type: 'buffer', sheetRows: 104 });
  if (book.SheetNames.length !== 1 || book.SheetNames[0] !== '対策一覧') return null;
  const sheet = book.Sheets['対策一覧'];
  if (Object.values(sheet).some((cell) => cell && typeof cell === 'object' && 'f' in cell)) return null;
  const cells = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', blankrows: false });
  if (!cells[1] || !STRATEGY_HEADERS.every((value, i) => cells[1][i] === value)) return null;
  const title = cells[0]?.[0];
  if (typeof title !== 'string' || !title.trim()) return null;
  const rows: StrategyRow[] = [];
  let note = '';
  for (const row of cells.slice(2)) {
    if (row.slice(1).every((cell) => cell === '') && typeof row[0] === 'string') {
      if (note) return null;
      note = row[0];
    } else {
      if (note || row.length !== 4 || !row.every((cell) => typeof cell === 'string' && cell.trim())) return null;
      rows.push(row as StrategyRow);
    }
  }
  if (!rows.length || rows.length > 100) return null;
  // sheetRows で切り捨てた原稿を誤って印刷しない。
  if (sheet['!fullref'] && XLSX.utils.decode_range(sheet['!fullref']).e.r >= 104) return null;
  return { title, rows, note };
}

export async function convertOfficePreview(source: string, cacheDir: string, converterUrl: string): Promise<string> {
  const hash = createHash('sha256').update('office-pdf-v1');
  for await (const chunk of createReadStream(source)) hash.update(chunk as Buffer);
  const key = hash.update(path.extname(source).toLowerCase()).digest('hex');
  const output = path.join(cacheDir, `${key}.pdf`);
  try { await fs.access(output); return output; } catch { /* 初回だけ生成する */ }
  const pending = inFlight.get(output);
  if (pending) return pending;
  if (inFlight.size >= 4) throw new Error('印刷用資料の準備が混み合っています。少し待って再試行してください。');
  const task = (async () => {
    await fs.mkdir(cacheDir, { recursive: true });
    const temporary = path.join(cacheDir, `${key}-${randomUUID()}.tmp`);
    try {
      const form = new FormData();
      form.append('files', await openAsBlob(source), `document${path.extname(source).toLowerCase()}`);
      const response = await fetch(`${converterUrl}/forms/libreoffice/convert`, {
        method: 'POST', body: form, signal: AbortSignal.timeout(65000),
      });
      if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('application/pdf')) {
        await response.body?.cancel();
        throw new Error('Office資料をPDFに変換できませんでした。ファイルの破損やパスワード設定を確認してください。');
      }
      let size = 0;
      const limit = new Transform({ transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length;
        callback(size > 100 * 1024 * 1024 ? new Error('印刷用PDFが100MBを超えています。') : null, chunk);
      } });
      await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), limit, createWriteStream(temporary, { flags: 'wx' }));
      const file = await fs.open(temporary, 'r');
      const signature = Buffer.alloc(5);
      try { await file.read(signature, 0, 5, 0); } finally { await file.close(); }
      if (signature.toString() !== '%PDF-') throw new Error('印刷用PDFを作成できませんでした。');
      await fs.rename(temporary, output);
      return output;
    } finally { await fs.rm(temporary, { force: true }); }
  })();
  inFlight.set(output, task);
  try { return await task; } finally { inFlight.delete(output); }
}
