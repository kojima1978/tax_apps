export type FinancialZipFile = {
  filename: string;
  displayName: string;
  mimeType: string;
  url: string;
};

const extensions: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export function safeArchiveName(value: string): string {
  const name = value.replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '');
  const safe = name || '資料';
  return /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(safe) ? '_'+safe : safe;
}

function entryName(file: FinancialZipFile, used: Set<string>): string {
  const extension = extensions[file.mimeType] || '';
  const base = safeArchiveName((file.displayName || file.filename).replace(/\.(pdf|jpe?g|png|webp)$/i, ''));
  let name = base + extension;
  for (let count = 2; used.has(name.normalize('NFC').toLowerCase()); count++) {
    name = `${base} (${count})${extension}`;
  }
  used.add(name.normalize('NFC').toLowerCase());
  return name;
}

export async function createFinancialZip(files: FinancialZipFile[], onProgress: (current: number, total: number) => void): Promise<Blob> {
  if (!files.length) throw new Error('ダウンロードするファイルを選んでください。');
  const { Zip, ZipPassThrough } = await import('fflate');
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const zip = new Zip((error, data) => {
    if (error) throw error;
    chunks.push(new Uint8Array(data));
  });
  const used = new Set<string>();
  for (const [index, file] of files.entries()) {
    onProgress(index + 1, files.length);
    const response = await fetch(file.url);
    if (!response.ok) throw new Error(`「${file.displayName || file.filename}」を取得できませんでした。もう一度お試しください。`);
    const content = new Uint8Array(await response.arrayBuffer());
    const entry = new ZipPassThrough(entryName(file, used));
    zip.add(entry);
    entry.push(content, true);
  }
  zip.end();
  return new Blob(chunks, { type: 'application/zip' });
}
