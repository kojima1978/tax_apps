import { toWareki } from './dates';

/** 検討資料の A4 縦の余白と、下に入れる作成日・ページ番号 */
export function draftPageStyle(today: string): string {
  const box = 'vertical-align: top; padding-top: 2mm; font-size: 8.5pt; color: #000;';
  return `@page { size: A4 portrait; margin: 14mm 16mm 16mm;
    @bottom-left { content: "作成日 ${toWareki(today)}"; ${box} }
    @bottom-center { content: counter(page) " / " counter(pages); ${box} }
    @bottom-right { content: "検討資料"; ${box} } }`;
}
