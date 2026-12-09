/**
 * 早見表ページ（/table）で印刷する表の選択。
 * 画面には常に全部出し、印刷だけ選んだ表に絞る。
 */
export const TABLE_PRINT_SECTIONS = [
  { id: 'taxTable', label: '相続税早見表' },
  { id: 'bracketRate', label: '加重平均適用税率表' },
  { id: 'taxBracket', label: '相続税の速算表' },
] as const;

export type TablePrintSectionId = (typeof TABLE_PRINT_SECTIONS)[number]['id'];

export const ALL_TABLE_PRINT_SECTION_IDS: readonly TablePrintSectionId[] =
  TABLE_PRINT_SECTIONS.map(s => s.id);

/** 必ず印刷する表。相続税早見表はこのページの本体なので選択の対象にしない。 */
export const REQUIRED_TABLE_PRINT_SECTION_IDS: readonly TablePrintSectionId[] = ['taxTable'];

/**
 * 追加で印刷するかを選べる表。加重平均適用税率表より下は参考資料なので、
 * チェックを入れたときだけ刷る（既定で付けると毎回2〜3枚出てしまう）。
 */
export const OPTIONAL_TABLE_PRINT_SECTIONS = TABLE_PRINT_SECTIONS.filter(
  ({ id }) => !REQUIRED_TABLE_PRINT_SECTION_IDS.includes(id),
);

/** 必ず印刷する表と、選ばれた追加の表を合わせた印刷対象。 */
export function tablePrintSelection(
  optionalSelection: ReadonlySet<TablePrintSectionId>,
): ReadonlySet<TablePrintSectionId> {
  return new Set([...REQUIRED_TABLE_PRINT_SECTION_IDS, ...optionalSelection]);
}

/**
 * 各表の囲みに付ける印刷用クラス。
 * 選ばれていない表は印刷から外し、印刷する表のうち先頭以外の前で改ページする
 * （先頭の前で改ページすると1枚目が白紙になる）。
 */
export function tablePrintSectionClasses(
  available: readonly TablePrintSectionId[],
  selected: ReadonlySet<TablePrintSectionId>,
): Record<TablePrintSectionId, string> {
  const classes = {} as Record<TablePrintSectionId, string>;
  let printedBefore = false;
  for (const { id } of TABLE_PRINT_SECTIONS) {
    if (!available.includes(id)) {
      classes[id] = '';
    } else if (!selected.has(id)) {
      classes[id] = 'print-excluded';
    } else {
      classes[id] = printedBefore ? 'print-page-break' : '';
      printedBefore = true;
    }
  }
  return classes;
}
