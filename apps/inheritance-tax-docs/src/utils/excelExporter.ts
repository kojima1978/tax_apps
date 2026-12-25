import type { DocListType, EditableDocumentList } from '@/constants';
import { LIST_NOTICES } from '@/constants/listNotices';
import { EXCEL_STYLES as styles, pushMergedRow, pushEmptyRow } from '../constants/excelStyles';
import { getContactLine, getFullAddress, type CompanyInfo } from '@/shared/staff-directory/company';
import { formatDate, toCircledNumber } from './helpers';
import { exportFileName } from './exportFileName';

interface ExcelExportParams {
  docListType: DocListType;
  documentList: EditableDocumentList;
  clientName: string;
  deceasedName: string;
  personInCharge: string;
  personInChargeContact: string;
  hideSubmitted?: boolean;
  excelTitle?: string;
  filenamePrefix?: string;
  company: CompanyInfo;
}

/**
 * Excel ファイルをエクスポート
 */
export async function exportToExcel(params: ExcelExportParams): Promise<void> {
  const XLSX = (await import('xlsx-js-style')).default;
  const {
    docListType,
    documentList,
    clientName,
    deceasedName,
    personInCharge,
    personInChargeContact,
    hideSubmitted = false,
    excelTitle = '相続税申告 資料準備ガイド',
    filenamePrefix = '相続税申告必要書類',
    company,
  } = params;
  const notices = LIST_NOTICES[docListType];
  const exportDate = formatDate(new Date());

  const wb = XLSX.utils.book_new();
  const wsData: object[][] = [];

  // タイトル行
  wsData.push([{ v: excelTitle, s: styles.title }]);
  wsData.push([{ v: `発行日: ${exportDate}`, s: styles.subTitle }]);
  wsData.push([{ v: company.name, s: styles.subTitle }]);
  wsData.push([{ v: '【お客様専用リスト】', s: styles.badge }]);
  pushEmptyRow(wsData);

  // 基本情報
  if (clientName || deceasedName || personInCharge || personInChargeContact) {
    const infoRow: object[] = [];
    if (clientName) infoRow.push({ v: `お客様名: ${clientName} 様`, s: styles.clientInfo });
    if (deceasedName) infoRow.push({ v: `被相続人: ${deceasedName} 様`, s: styles.clientInfo });
    wsData.push(infoRow);
    if (personInCharge || personInChargeContact) {
      const chargeRow: object[] = [];
      if (personInCharge) chargeRow.push({ v: `担当者: ${personInCharge}`, s: styles.clientInfo });
      if (personInChargeContact) chargeRow.push({ v: `連絡先: ${personInChargeContact}`, s: styles.clientInfo });
      wsData.push(chargeRow);
    }
    pushEmptyRow(wsData);
  }

  // セル結合用の配列
  const noticeRows: number[] = [];
  const categoryHeaderRows: number[] = [];

  // 注意事項
  pushMergedRow(wsData, noticeRows, '【ご確認ください】', styles.noticeHeader);
  pushMergedRow(wsData, noticeRows, `・${notices.handling}`, styles.noticeText);
  pushMergedRow(wsData, noticeRows, '・「取得代行可」の書類は弊社で取得代行を行うことが可能です。詳しくは担当者にお尋ねください。', styles.noticeText);
  notices.excelExtra.forEach((text) => pushMergedRow(wsData, noticeRows, text, styles.noticeText));
  pushEmptyRow(wsData);

  // 各カテゴリのデータ
  const activeCats = documentList.filter(cat => !cat.isDisabled);
  activeCats.forEach((category, catIdx) => {
    const docs = category.documents
      .filter(doc => !doc.excluded)
      .filter(doc => !hideSubmitted || !doc.checked);

    if (docs.length === 0) return;

    const catNum = toCircledNumber(catIdx + 1);
    pushMergedRow(wsData, categoryHeaderRows, `■ ${catNum} ${category.name}（${docs.length}件）`, styles.categoryHeader);

    // テーブルヘッダー
    wsData.push([
      { v: '✓', s: styles.tableHeader },
      { v: '必要書類名', s: styles.tableHeader },
      { v: '内容説明', s: styles.tableHeader },
      { v: '取得方法', s: styles.tableHeader },
      { v: '代行', s: styles.tableHeader },
    ]);

    docs.forEach((doc, i) => {
      const cellStyle = doc.urgent ? styles.urgentCell : (i % 2 === 0 ? styles.documentCell : styles.documentCellAlt);
      const urgentPrefix = doc.urgent ? '【急】' : '';
      const customSuffix = doc.isCustom ? ' [追加]' : '';
      const docNumber = `${i + 1}`;
      const nameBase = `${urgentPrefix}${doc.name}${customSuffix}`;
      const nameWithStatus = doc.checked ? `[済] ${docNumber} ${nameBase}` : `${docNumber} ${nameBase}`;

      // 個別名リスト
      const docName = doc.specificNames.length > 0
        ? nameWithStatus + '\n' + doc.specificNames.map((n, j) => `(${j + 1}) ${n.text}`).join('\n')
        : nameWithStatus;

      wsData.push([
        { v: doc.checked ? '☑' : '☐', s: doc.urgent ? styles.urgentBadge : styles.checkCell },
        { v: docName, s: cellStyle },
        { v: doc.description, s: cellStyle },
        { v: doc.howToGet || '-', s: cellStyle },
        { v: doc.canDelegate ? '可' : '', s: doc.canDelegate ? styles.delegateBadge : cellStyle },
      ]);
    });

    pushEmptyRow(wsData);
  });

  // 留意事項
  pushMergedRow(wsData, noticeRows, '【ご留意事項】', styles.noticeHeader);
  notices.excelCautions.forEach((text) => pushMergedRow(wsData, noticeRows, text, styles.noticeText));

  pushEmptyRow(wsData);

  // フッター
  wsData.push([{ v: [getFullAddress(company), getContactLine(company)].filter(Boolean).join(' / '), s: styles.footer }]);

  // ワークシート作成
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // 列幅設定
  ws['!cols'] = [
    { wch: 6 },  // チェック
    { wch: 35 }, // 必要書類名
    { wch: 40 }, // 内容説明
    { wch: 35 }, // 取得方法
    { wch: 8 },  // 代行
  ];

  // 行の高さ設定
  ws['!rows'] = [
    { hpt: 35 }, // タイトル行
  ];

  // 印刷設定
  ws['!pageSetup'] = {
    fitToWidth: 1,
    fitToHeight: 0,
    orientation: 'portrait',
    paperSize: 9, // A4
  };

  // セル結合
  const merges = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }, // タイトル
    { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } }, // 発行日
    { s: { r: 2, c: 0 }, e: { r: 2, c: 4 } }, // 事務所名
    { s: { r: 3, c: 0 }, e: { r: 3, c: 4 } }, // モード表示
  ];

  [...categoryHeaderRows, ...noticeRows].forEach((rowNum) => {
    merges.push({ s: { r: rowNum, c: 0 }, e: { r: rowNum, c: 4 } });
  });

  ws['!merges'] = merges;

  XLSX.utils.book_append_sheet(wb, ws, '必要書類リスト');

  XLSX.writeFile(wb, exportFileName([clientName, filenamePrefix], 'xlsx'));
}
