import { afterEach, describe, expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';
import { createFinancialZip, safeArchiveName } from './financialZip';

afterEach(() => vi.unstubAllGlobals());

describe('手続き書類のZIP', () => {
  it('同名と日本語の表示名を扱い、選んだPDFと画像の内容を保持する', async () => {
    const fetchFile = vi.fn()
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3])))
      .mockResolvedValueOnce(new Response(new Uint8Array([4, 5, 6])))
      .mockResolvedValueOnce(new Response(new Uint8Array([7, 8, 9])));
    vi.stubGlobal('fetch', fetchFile);
    const progress = vi.fn();
    const zip = await createFinancialZip([
      { filename: 'a.pdf', displayName: '申請書', mimeType: 'application/pdf', url: '/a' },
      { filename: 'b.pdf', displayName: '申請書.pdf', mimeType: 'application/pdf', url: '/b' },
      { filename: 'c.png', displayName: '../記入例', mimeType: 'image/png', url: '/c' },
    ], progress);
    expect(zip.type).toBe('application/zip');
    const entries = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(Object.keys(entries)).toEqual(['申請書.pdf', '申請書 (2).pdf', '_記入例.png']);
    expect([...entries['申請書.pdf']]).toEqual([1, 2, 3]);
    expect([...entries['申請書 (2).pdf']]).toEqual([4, 5, 6]);
    expect([...entries['_記入例.png']]).toEqual([7, 8, 9]);
    expect(progress.mock.calls).toEqual([[1, 3], [2, 3], [3, 3]]);
    expect(fetchFile.mock.calls).toEqual([['/a'], ['/b'], ['/c']]);
    expect(safeArchiveName('CON')).toBe('_CON');
  });

  it('ファイル取得が失敗するとZIPを返さない', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    await expect(createFinancialZip([
      { filename: 'missing.pdf', displayName: '', mimeType: 'application/pdf', url: '/missing' },
    ], vi.fn())).rejects.toThrow('missing.pdf');
  });
});
