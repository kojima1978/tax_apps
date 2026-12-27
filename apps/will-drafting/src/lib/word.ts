import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, LevelFormat, LineRuleType, PageOrientation, Paragraph, PageNumber, ShadingType,
  Tab, TabStopType, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType, type ISectionOptions, type IParagraphOptions,
} from 'docx';
import type { CheckItem } from './checks';
import type { ComposedClause, Composition } from './compose';
import { toWareki } from './dates';
import { requiredDocuments } from './documents';
import { formatFraction } from './fraction';
import { familyStatus, RENUNCIATION_NOTICE } from './family-tree';
import { manualShareNotice, type HeirResult } from './heirs';
import { paginateInventory } from './inventory-pages';
import {
  DOCUMENTS_NOTE, HOLOGRAPH_RULES, HOLOGRAPH_WARNING, NOT_A_WILL, notarialPeople, RESERVE_NOTE, reserveTable, signatureRows, statusMarks, summaryContent, WITNESS_NOTE,
} from './print-content';
import { PRINTS, type PrintKind } from './prints';
import type { ProposalTable } from './proposals';
import type { ReserveResult } from './reserve';
import type { CaseBody } from './schema';
import { CHECK_SHEET_GUIDE, CHECK_SHEET_TITLE, checkSheet, checkSheetTables } from './check-sheet';
import { WORKSHEET_TITLE, WORKSHEET_WIDTHS, WORKSHEET_MANY_WIDTHS, worksheetGroups, type Worksheet } from './worksheet';

/** Word の書き出し（SPEC 8.7）。中身は印刷と同じ print-content・compose から作る */

const FONT = { ascii: 'Yu Mincho', hAnsi: 'Yu Mincho', eastAsia: '游明朝', cs: 'Yu Mincho' };
const mm = (value: number) => Math.round(value * 1440 / 25.4);
/** 游明朝は「倍数」だと行が大きく開くので、行の高さは固定にする（単位は 1/20 pt） */
const exact = (points: number) => ({ line: points * 20, lineRule: LineRuleType.EXACT });
/** 編集で文字を大きくしても行が広がるよう、表と本文は最小行高にする。 */
const lineAtLeast = (points: number) => ({ line: points * 20, lineRule: LineRuleType.AT_LEAST });
const A4 = { width: mm(210), height: mm(297) };
const PORTRAIT = 178;

/** 文字列の中の \t は Word のタブにならないので、部品に置き換える */
const tabbed = (...parts: string[]) => parts.flatMap((part, index) => index === 0 ? [part] : [new Tab(), part]);

type Block = Paragraph | Table;
/** ☑ は游明朝に無く、色付きの絵文字に置き換わることがあるので、書体を決めておく */
const paragraph = (text: string, options: IParagraphOptions = {}, run: { bold?: boolean; size?: number } = {}): Paragraph =>
  new Paragraph({ spacing: lineAtLeast(17), ...options, children: text.split(/(☑)/).filter(Boolean).map((part) => new TextRun({ text: part, ...run, ...(part === '☑' ? { font: 'Segoe UI Symbol' } : {}) })) });
/** 改行を含む文は、段落に分ける */
const paragraphs = (text: string, options: IParagraphOptions = {}): Paragraph[] => text.split('\n').map((line) => paragraph(line, options));
const title = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, children: [new TextRun(text)] });
const heading = (text: string, pageBreakBefore = false) => new Paragraph({ heading: HeadingLevel.HEADING_2, pageBreakBefore, children: [new TextRun(text)] });
const bullets = (texts: readonly string[], size = 21): Paragraph[] =>
  texts.map((text) => new Paragraph({ numbering: { reference: 'bullets', level: 0 }, spacing: exact(size > 20 ? 17 : 14), children: [new TextRun({ text, size })] }));
const note = (text: string, alignment: IParagraphOptions['alignment'] = AlignmentType.LEFT) => paragraph(text, { alignment, spacing: { ...exact(13), before: 60, after: 60 } }, { size: 18 });

type Cell = string | Paragraph[];
interface TableOptions {
  widths: number[];
  head?: Cell[];
  headerSpans?: number[];
  groupHeading?: string;
  /** 1つだけの行は、表の端から端までの見出し */
  rows: Cell[][];
  align?: ('left' | 'center' | 'right')[];
  labelColumn?: boolean;
  size?: number;
  line?: number;
  padding?: number;
  /** 小さい表をひとまとまりにする */
  together?: boolean;
  /** ページを先に決める財産目録に限って固定行高にする */
  fixedLine?: boolean;
}
/** widths は mm。列とセルの両方に入れる（片方だけだと Word 以外で崩れる） */
function table({ widths, head, headerSpans, groupHeading, rows, align = [], labelColumn = false, size = 19, line = 14, padding = 50, together = false, fixedLine = false }: TableOptions): Table {
  const columns = widths.map(mm);
  const cell = (content: Cell, index: number, header: boolean, span = 1, keepNext = false) => new TableCell({
    columnSpan: span, width: { size: columns.slice(index, index + span).reduce((total, width) => total + width, 0), type: WidthType.DXA },
    margins: { top: padding, bottom: padding, left: 80, right: 80 },
    verticalAlign: VerticalAlign.TOP,
    ...(header ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F1F1' } } : {}),
    children: typeof content !== 'string' ? content : content.split('\n').map((text) => paragraph(text, { alignment: header ? AlignmentType.LEFT : align[index] ?? AlignmentType.LEFT, spacing: fixedLine ? exact(line) : lineAtLeast(line), keepNext }, { size, bold: header })),
  });
  let headerIndex = 0;
  return new Table({
    width: { size: columns.reduce((total, width) => total + width, 0), type: WidthType.DXA }, columnWidths: columns, layout: TableLayoutType.FIXED,
    rows: [
      ...(groupHeading ? [new TableRow({ tableHeader: true, cantSplit: true, children: [cell(groupHeading, 0, true, columns.length, true)] })] : []),
      ...(head ? [new TableRow({ tableHeader: true, cantSplit: true, children: head.map((content, index) => {
        const span = headerSpans?.[index] ?? 1;
        const result = cell(content, headerIndex, true, span, true);
        headerIndex += span;
        return result;
      }) })] : []),
      ...rows.map((row, rowIndex) => {
        const keepNext = together && rowIndex < rows.length - 1;
        return new TableRow({ cantSplit: true, children: row.length === 1 && columns.length > 1 ? [cell(row[0]!, 0, true, columns.length, true)] : row.map((content, index) => cell(content, index, labelColumn && index === 0, 1, keepNext)) });
      }),
    ],
  });
}

const clauseBlocks = (clauses: ComposedClause[], compact = false): Block[] => clauses.flatMap((clause) => [
  ...(clause.number === null ? [] : [paragraph(`第${clause.number}条`, { keepNext: true, spacing: { ...lineAtLeast(compact ? 15 : 17), before: compact ? 100 : 160 } })]),
  ...paragraphs(clause.text, clause.number === null ? { spacing: { ...lineAtLeast(compact ? 15 : 17), before: compact ? 100 : 160 } } : { keepNext: clause.items.length > 0, spacing: lineAtLeast(compact ? 15 : 17) }),
  ...clause.items.flatMap((lines, position) => lines.map((line, row) => paragraph(
    `${clause.items.length > 1 ? (row === 0 ? `${position + 1}　` : '　　') : ''}${line}`,
    { indent: { left: 420 }, keepNext: row < lines.length - 1, spacing: { ...lineAtLeast(compact ? 15 : 17), before: row === 0 ? (compact ? 40 : 60) : 0 } },
  ))),
]);

const LINE = { style: BorderStyle.SINGLE, size: 4, color: '000000', space: 1 };
const signature = (rows: [string, string][]): Paragraph[] => rows.map(([label, value], index) => new Paragraph({
  keepNext: index < rows.length - 1, indent: { left: mm(PORTRAIT - 110) }, border: { bottom: LINE, between: LINE }, spacing: { ...exact(18), before: index === 0 ? 480 : 180 },
  tabStops: [{ type: TabStopType.LEFT, position: mm(PORTRAIT - 88) }, { type: TabStopType.RIGHT, position: mm(PORTRAIT) }],
  children: [new TextRun({ children: tabbed(label, value, ...(label === '氏名' ? ['㊞'] : [])) })],
}));

/** 検討資料のページ。印刷と同じく、作成日・ページ番号・「検討資料」を下に入れる */
const draftSection = (children: Block[], today: string): ISectionOptions => ({
  properties: { page: { size: A4, margin: { top: mm(14), bottom: mm(20), left: mm(16), right: mm(16), header: mm(8), footer: mm(9) } } },
  footers: { default: new Footer({ children: [new Paragraph({
    tabStops: [{ type: TabStopType.CENTER, position: mm(PORTRAIT / 2) }, { type: TabStopType.RIGHT, position: mm(PORTRAIT) }],
    children: [new TextRun({ size: 17, children: [`作成日 ${toWareki(today)}`, new Tab(), PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES, new Tab(), '検討資料'] })],
  })] }) },
  children,
});

const wordDocument = (name: string, sections: ISectionOptions[]): Document => new Document({
  title: name, creator: '遺言書作成補助',
  styles: { default: {
    document: { run: { font: FONT, size: 21, language: { eastAsia: 'ja-JP' } } },
    heading1: { run: { font: FONT, size: 30, bold: true, color: '000000' }, paragraph: { spacing: { ...exact(24), before: 120, after: 160 }, keepNext: true } },
    heading2: { run: { font: FONT, size: 22, bold: true, color: '000000' }, paragraph: { spacing: { ...exact(18), before: 220, after: 100 }, keepNext: true, border: { bottom: LINE } } },
  } },
  numbering: { config: [{ reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '・', alignment: AlignmentType.LEFT, style: { run: { font: FONT }, paragraph: { indent: { left: 260, hanging: 260 } } } }] }] },
  sections,
});

export interface PrintWordInput {
  body: CaseBody; heirs: HeirResult; reserve: ReserveResult; checks: CheckItem[]; composition: Composition; today: string;
  /** 財産目録の通し番号に使う、手書きした本文の枚数 */
  bodyPages: number | null;
}

function summaryBlocks({ body, heirs, reserve, checks, composition }: PrintWordInput): Block[] {
  const { rows, conditions, others, topics } = summaryContent(body, checks);
  const amounts = reserveTable(body, reserve);
  const shareOf = new Map(heirs.heirs.map((heir) => [heir.personId, formatFraction(heir.share)]));
  return [
    note(statusMarks(composition, checks), AlignmentType.RIGHT), title(PRINTS.summary.label),
    paragraph(`${body.testator.name || '氏名未入力'} 様`, {}, { size: 24 }),
    heading('ご家族'),
    ...(heirs.status === 'manual' ? [note(manualShareNotice(heirs))] : []),
    ...(body.special.fetus || body.persons.some((person) => person.fetus) ? [note('胎児の出生状況により割合が変わります。')] : []),
    ...(body.persons.some((person) => person.renounced) ? [note(RENUNCIATION_NOTICE)] : []),
    // 関係図は印刷だけ。Word では、あとから直せる表にする
    table({ padding: 30, widths: [55, 35, 48, 40], head: ['氏名', '続柄', '親にあたる人', '法定相続分'], rows: body.persons.map((person) => {
      const status = familyStatus(person, body.persons).join('・');
      return [`${person.name || '氏名未入力'}${status ? `（${status}）` : ''}`, `${person.relationLabel}${heirs.heirs.find((heir) => heir.personId === person.id)?.representing ? person.dualQualification ? '（代襲含む）' : '（代襲）' : ''}`, body.persons.find((parent) => parent.id === person.parentPersonId)?.name ?? '—', shareOf.get(person.id) ?? '－'];
    }) }),
    heading('誰に何を渡すか'),
    table({ padding: 30, widths: [80, 52, 46], head: ['財産', '受け取る人', '先に亡くなっていたとき'], rows: rows.length > 0 ? rows.map((row) => [row.what, row.who, row.next]) : [['まだ決めていません', '', '']] }),
    ...(conditions.length > 0 ? [heading('代償金・負担などの条件'), table({ widths: [70, 108], head: ['財産', '条件'], rows: conditions.map((entry) => [entry.what, entry.text]) })] : []),
    ...(others ? [note(others)] : []),
    heading('遺留分（最低限の取り分）との関係'),
    ...(reserve.blockers.length > 0 ? [note('次の理由で、遺留分の不足額はまだ計算できません。'), ...bullets(reserve.blockers, 19)] : []),
    table({
      together: amounts.rows.length <= 12, widths: [52, 32, 22, 16, 28, 28], head: ['受け取る人', ...amounts.columns], align: ['left', 'right', 'right', 'right', 'right', 'right'],
      rows: amounts.rows.map((row) => [`${row.name}　${row.note}`, ...row.cells]),
    }),
    note(RESERVE_NOTE),
    ...(topics.length > 0 ? [heading('ご相談したいこと・専門家に確かめること'), ...bullets(topics)] : []),
  ];
}

const holographBlocks = ({ body, checks, composition }: PrintWordInput): Block[] => [
  note(statusMarks(composition, checks), AlignmentType.RIGHT),
  table({ widths: [PORTRAIT], rows: [[[paragraph(HOLOGRAPH_WARNING, {}, { bold: true, size: 24 }), ...bullets(HOLOGRAPH_RULES, 20)]]] }),
  title('遺言書'), ...clauseBlocks(composition.clauses), ...signature(signatureRows(body, 'holograph')),
];

const notarialBlocks = ({ body, heirs, checks, composition }: PrintWordInput): Block[] => [
  note(statusMarks(composition, checks), AlignmentType.RIGHT),
  title('遺言公正証書（文案）'), ...clauseBlocks(composition.clauses, true), ...signature(signatureRows(body, 'notarial')),
  heading('関係者一覧', true),
  table({
    widths: [34, 38, 36, 48, 22], head: ['区分', '氏名', '生年月日', '住所', '職業'],
    rows: notarialPeople(body, heirs).map((person) => [person.roles, person.name, toWareki(person.birthDate), person.address, person.occupation]),
  }),
  heading('必要書類'), note(DOCUMENTS_NOTE),
  table({ widths: [14, 164], head: ['確認', '書類'], align: ['center'], rows: requiredDocuments(body, heirs).map((label) => ['□', label]) }),
  heading('証人になれない人'), note(WITNESS_NOTE),
];

/** 財産目録。どのページにも署名の欄が要るので、1ページを1セクションにして下端に置く */
function inventorySections({ composition, bodyPages }: PrintWordInput): ISectionOptions[] {
  const pages = paginateInventory(composition.inventory);
  const width = 169;
  return pages.map((page, index) => ({
    properties: { page: { size: A4, margin: { top: mm(15), bottom: mm(40), left: mm(25), right: mm(15), header: mm(5), footer: mm(20) } } },
    footers: { default: new Footer({ children: [new Paragraph({
      tabStops: [{ type: TabStopType.LEFT, position: mm(width - 105) }, { type: TabStopType.RIGHT, position: mm(width) }],
      children: [new TextRun({ children: tabbed(bodyPages === null ? '　　　／　　　' : `${bodyPages + index + 1}/${bodyPages + pages.length}`, '署名') }), new TextRun({ children: tabbed('', '㊞'), underline: {} })],
    })] }) },
    children: [title('財産目録'), table({ widths: [12, width - 12], align: ['center'], size: 22, line: 17, fixedLine: true, rows: page.map((entry) => [String(entry.number), entry.lines.join('\n')]) })],
  }));
}

export function printWord(kind: PrintKind, input: PrintWordInput): Document {
  if (kind === 'inventory') return wordDocument(PRINTS.inventory.label, inventorySections(input));
  const blocks = { summary: summaryBlocks, holograph: holographBlocks, notarial: notarialBlocks }[kind](input);
  return wordDocument(PRINTS[kind].label, [draftSection(blocks, input.today)]);
}

const LANDSCAPE = 273;
const landscapePage = { page: { size: { ...A4, orientation: PageOrientation.LANDSCAPE }, margin: { top: mm(12), bottom: mm(16), left: mm(12), right: mm(12), header: mm(5), footer: mm(8) } } };
/** 横向き資料にも、編集中に更新されるページ番号を付ける。 */
const landscapeSection = (children: Block[], today: string): ISectionOptions => ({
  properties: landscapePage,
  footers: { default: new Footer({ children: [new Paragraph({
    tabStops: [{ type: TabStopType.CENTER, position: mm(LANDSCAPE / 2) }, { type: TabStopType.RIGHT, position: mm(LANDSCAPE) }],
    children: [new TextRun({ size: 17, children: [`作成日 ${toWareki(today)}`, new Tab(), PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES, new Tab(), '検討資料'] })],
  })] }) },
  children,
});
/** お客様に渡す A4 横の紙の、題名まで */
const landscapeHead = (name: string, body: CaseBody, today: string): Paragraph[] => [
  new Paragraph({ spacing: exact(13), tabStops: [{ type: TabStopType.RIGHT, position: mm(LANDSCAPE) }], children: [new TextRun({ size: 18, children: tabbed(`作成日 ${toWareki(today)}`, NOT_A_WILL) })] }),
  title(name), paragraph(`${body.testator.name || '氏名未入力'} 様`, { spacing: { ...exact(17), after: 80 } }, { size: 24 }),
];

/** お客様に見せる分け方の比較。A4 横 */
export function proposalWord(name: string, body: CaseBody, { titles, rows, notes, assets }: ProposalTable, today: string): Document {
  const split = rows.findIndex((row) => row.label === '金額の前提');
  const overview = split < 0 ? rows : rows.slice(0, split);
  const financial = split < 0 ? [] : rows.slice(split);
  const comparison = (entries: typeof rows, label: number, compact = false) => {
    const size = compact ? 19 : 20;
    const line = compact ? 13 : 14;
    return table({
      widths: [label, ...titles.map(() => (LANDSCAPE - label) / titles.length)], labelColumn: true, size, line, padding: compact ? 25 : 50,
      head: ['', ...titles.map((text) => [paragraph(text, { alignment: AlignmentType.CENTER, spacing: lineAtLeast(line + 2), keepNext: true }, { bold: true, size: size + 3 })])],
      rows: entries.map((row) => [row.label, ...row.cells.map((lines): Cell => row.kind === 'bullet'
        ? lines.map((text) => new Paragraph({ numbering: { reference: 'bullets', level: 0 }, spacing: lineAtLeast(line), children: [new TextRun({ text, size })] }))
        : row.kind === 'amount' ? lines.map((text) => paragraph(text, { alignment: AlignmentType.RIGHT, spacing: lineAtLeast(line + 2) }, { bold: true, size: size + 2 }))
          : lines.join('\n'))]),
    });
  };
  return wordDocument(name, [landscapeSection([
    ...landscapeHead(name, body, today),
    ...(assets.groups.length > 0 ? [
      heading('財産ごとの受取人・割合の比較'),
      table({
        widths: [68, 33, ...titles.map(() => (LANDSCAPE - 101) / titles.length)],
        head: ['財産', '評価額', ...titles.map((title, column) => assets.common[column].length > 0 ? `${title}\n共通の受取人・割合：${assets.common[column].join('、')}` : title)],
        align: ['left', 'right'], padding: 25, size: 19,
        rows: assets.groups.flatMap((group) => [[`${group.label}　${group.rows.length}件`], ...group.rows.map((row) => [row.label, row.value, ...row.cells.map((lines) => lines.join('、'))])]),
      }),
    ] : []),
    heading('各案の特徴', assets.groups.length > 0),
    comparison(overview, 34),
    ...bullets(notes, 18),
    ...(financial.length > 0 ? [
      heading('お一人ごとの金額・遺留分の比較', financial.filter((row) => row.kind === 'amount').length >= 5 && titles.length >= 3),
      comparison(financial, 49, true),
    ] : []),
  ], today)]);
}

/** 選択肢を1行に収まる分ずつ並べる。Word に任せると、□ と名前の間で行が分かれる */
export function optionLines(options: string[], limit: number): string {
  return options.reduce<string[]>((lines, option) => {
    const last = lines.at(-1);
    return last !== undefined && last.length + 2 + option.length <= limit ? [...lines.slice(0, -1), `${last}　　${option}`] : [...lines, option];
  }, []).join('\n');
}

/** 相談シート。A4 横 */
export function worksheetWord(body: CaseBody, { guide, rows, others, totals, notes }: Worksheet, today: string): Document {
  const many = rows.some((row) => row.who.length > 6);
  const widths = many ? [...WORKSHEET_MANY_WIDTHS.slice(0, 3), WORKSHEET_MANY_WIDTHS[3] / 2, WORKSHEET_MANY_WIDTHS[3] / 2, WORKSHEET_MANY_WIDTHS[4]] : WORKSHEET_WIDTHS;
  const groups = worksheetGroups(rows);
  return wordDocument(WORKSHEET_TITLE, [landscapeSection([
      ...landscapeHead(WORKSHEET_TITLE, body, today), note(guide),
      ...groups.flatMap((group, index): Block[] => [
        ...(index > 0 ? [new Paragraph({ spacing: exact(5), children: [] })] : []),
        table({
          widths, groupHeading: group.title, head: ['番号', '財産', '評価額', 'だれに・どれだけ', 'どのように'],
          headerSpans: many ? [1, 1, 1, 2, 1] : undefined, align: ['left', 'left', 'right'],
          rows: group.rows.map((row): Cell[] => [
            row.number, row.what, row.value,
            ...(many ? [row.who.filter((_, i) => i % 2 === 0).join('\n'), row.who.filter((_, i) => i % 2 === 1).join('\n')] : [row.who.join('\n')]),
            row.how.join('\n'),
          ]),
        }),
      ]),
      ...(totals.length > 0 ? [heading('お一人ごとの合計（目安）'), table({
        together: totals.length <= 12, widths: [90, 61, 61, 61], head: ['受け取る人', '受け取る額', '全体に占める割合', '遺留分に足りない額'], align: ['left', 'right', 'right', 'right'],
        rows: totals.map((row) => [row.label, row.amount, row.percent, row.shortage]),
      })] : []),
      ...bullets(notes, 18),
      heading('あわせて決めておくこと'),
      table({ together: true, widths: [80, 193], labelColumn: true, rows: others.map((row) => [row.label, optionLines(row.options, 55) || '\n\n\n']) }),
    ], today)]);
}

/** お客様と書類を見ながら確かめる紙。A4 縦 */
export function checkSheetWord(body: CaseBody, heirs: HeirResult, checks: CheckItem[], today: string): Document {
  const sheet = checkSheet(body, heirs, checks);
  return wordDocument(CHECK_SHEET_TITLE, [draftSection([
    title(CHECK_SHEET_TITLE),
    paragraph(`${body.testator.name || '氏名未入力'} 様`, {}, { size: 24 }),
    paragraph('確認した日　　　　年　　月　　日', { alignment: AlignmentType.RIGHT }),
    note(CHECK_SHEET_GUIDE),
    ...checkSheetTables(sheet).flatMap((entry): Block[] => {
      const align = entry.head.map((label, index) => label === '確認' ? 'center' : index === entry.amount ? 'right' : 'left');
      if (entry.key === 'assets') {
        const groups = sheet.assets;
        return [heading(entry.title), ...groups.flatMap((group, index): Block[] => [
          ...(index > 0 ? [new Paragraph({ spacing: exact(5), children: [] })] : []),
          table({ widths: entry.widths, head: entry.head, groupHeading: group.label, align, rows: group.rows.map((row) => ['□', row.what, row.value, row.missing]) }),
        ])];
      }
      return [heading(entry.title), table({ widths: entry.widths, head: entry.head, align, rows: entry.rows, together: entry.key === 'documents' && entry.rows.length <= 10 })];
    }),
  ], today)]);
}
