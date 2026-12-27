import {
  AlignmentType, Document, HeadingLevel, LevelFormat, LineRuleType, Packer, Paragraph, TextRun,
  type IParagraphOptions, type IRunOptions,
} from 'docx';
import type { GuidelineBlock } from '@/constants/guideline';

const font = { ascii: 'Yu Gothic', hAnsi: 'Yu Gothic', eastAsia: '游ゴシック', cs: 'Yu Gothic' };
const mm = (value: number) => Math.round(value * 1440 / 25.4);
// 日本語フォントの自動行高で余分なページが発生しないよう、印刷時と同程度の行間にする。
const spacing = (points: number, before = 0, after = 0) => ({ line: points * 20, lineRule: LineRuleType.EXACT, before, after });
const itemIndent = mm(7);

function paragraph(text: string, options: IParagraphOptions, run: IRunOptions = {}): Paragraph {
  return new Paragraph({
    ...options,
    children: text.split(/\r\n|\r|\n/).map((line, index) => new TextRun({ ...run, text: line, ...(index > 0 ? { break: 1 } : {}) })),
  });
}

function wordParagraphs(block: GuidelineBlock): Paragraph[] {
  switch (block.kind) {
    case 'title':
      return [paragraph(block.text, { heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, spacing: spacing(24, 0, 180), keepNext: true }, { size: 33, bold: true })];
    case 'heading':
      return [paragraph(block.text, { heading: HeadingLevel.HEADING_1, spacing: spacing(19, 150, 60), keepNext: true }, { size: 25, bold: true })];
    case 'item': {
      const [heading, ...body] = block.text.split(/\r\n|\r|\n/);
      return [
        paragraph(heading, { numbering: { reference: 'guideline-items', level: 0 }, spacing: spacing(16, 80), keepNext: body.length > 0 }, { bold: true }),
        ...(body.length > 0 ? [paragraph(body.join('\n'), { indent: { left: itemIndent }, spacing: spacing(16, 0, 50) })] : []),
      ];
    }
    case 'paragraph':
      return [paragraph(block.text, { spacing: spacing(16, 0, 80) })];
  }
}

export function createGuidelineWord(blocks: GuidelineBlock[]): Promise<Blob> {
  const document = new Document({
    title: blocks.find(block => block.kind === 'title')?.text ?? '相続対策の基本ガイドライン',
    creator: '必要書類管理',
    styles: { default: {
      document: { run: { font, size: 22, color: '000000', language: { eastAsia: 'ja-JP' } } },
      title: { run: { font, size: 33, bold: true, color: '000000' } },
      heading1: { run: { font, size: 25, bold: true, color: '000000' } },
    } },
    numbering: { config: [{ reference: 'guideline-items', levels: [{
      level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT,
      style: { run: { font }, paragraph: { indent: { left: itemIndent, hanging: mm(4) } } },
    }] }] },
    sections: [{
      properties: { page: { size: { width: mm(210), height: mm(297) }, margin: { top: mm(15), bottom: mm(15), left: mm(15), right: mm(15) } } },
      children: blocks.flatMap(wordParagraphs),
    }],
  });
  return Packer.toBlob(document);
}
