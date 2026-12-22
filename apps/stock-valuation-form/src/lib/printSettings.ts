// 印刷画面で選んだ設定の控え。人ごとの好みなので案件ではなくこの端末に残す。
// どの表を刷るかは会社の判定で変わるため控えない（毎回、第２表の判定から選び直す）。

/** 現在の表だけを刷るか、表を選んで刷るか */
export type PrintScope = 'current' | 'selected';

export interface PrintSettings {
  scope: PrintScope;
  pageNumbers: boolean;
}

const STORAGE_KEY = 'stock-valuation-form-print-settings';

export const DEFAULT_PRINT_SETTINGS: PrintSettings = { scope: 'selected', pageNumbers: false };

/** 控えを読む。壊れている・知らない値なら、その項目だけ既定に戻す。 */
export function parsePrintSettings(stored: string | null): PrintSettings {
  try {
    const value = JSON.parse(stored ?? 'null') as Partial<Record<keyof PrintSettings, unknown>> | null;
    return {
      scope: value?.scope === 'current' ? 'current' : DEFAULT_PRINT_SETTINGS.scope,
      pageNumbers: value?.pageNumbers === true,
    };
  } catch {
    return DEFAULT_PRINT_SETTINGS;
  }
}

export const loadPrintSettings = (): PrintSettings => parsePrintSettings(localStorage.getItem(STORAGE_KEY));

export const savePrintSettings = (settings: PrintSettings): void => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
};
