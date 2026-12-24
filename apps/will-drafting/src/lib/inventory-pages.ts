import { describeAsset } from './compose';
import type { Asset } from './schema';

/** 財産目録のページ割り。各ページに署名の欄が要るので、ブラウザの改ページに任せず先に決める。 */

export interface InventoryEntry { number: number; lines: string[]; continued: boolean }
export type InventoryPage = InventoryEntry[];

/** 1ページに入る行数と、1行に入る全角の文字数（印刷の CSS の字の大きさ・余白に合わせた値） */
export const LINES_PER_PAGE = 32;
export const CHARS_PER_LINE = 38;

const widthOf = (text: string): number => [...text].reduce((total, char) => total + (/[\u0020-\u007e\uff61-\uff9f]/.test(char) ? 0.5 : 1), 0);
export const rowsOf = (line: string): number => Math.max(1, Math.ceil(widthOf(line) / CHARS_PER_LINE));

export function paginateInventory(assets: Asset[]): InventoryPage[] {
  const pages: InventoryPage[] = [[]];
  let used = 0;
  assets.forEach((asset, index) => {
    const lines = describeAsset(asset);
    const need = lines.reduce((total, line) => total + rowsOf(line), 0);
    // 1ページに収まる財産は、途中で切らずに次のページへ送る
    if (used > 0 && used + need > LINES_PER_PAGE && need <= LINES_PER_PAGE) { pages.push([]); used = 0; }
    let entry: InventoryEntry = { number: index + 1, lines: [], continued: false };
    pages[pages.length - 1].push(entry);
    for (const line of lines) {
      const rows = rowsOf(line);
      if (used + rows > LINES_PER_PAGE && entry.lines.length > 0) {
        entry = { number: index + 1, lines: [], continued: true };
        pages.push([entry]);
        used = 0;
      }
      entry.lines.push(line);
      used += rows;
    }
  });
  return pages;
}
