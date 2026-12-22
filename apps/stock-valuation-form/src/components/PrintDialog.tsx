import { TABS } from '@/data/constants';
import type { PrintScope, PrintSettings } from '@/lib/printSettings';
import type { TableId } from '@/types/form';
import { Modal } from '@/components/ui/Modal';

interface ExtraSheet {
  label: string;
  note: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

interface PrintDialogProps {
  settings: PrintSettings;
  onSettingsChange: (settings: PrintSettings) => void;
  /** 「現在の表だけ」で刷るものの名前（サマリーを開いていればサマリー） */
  currentLabel: string;
  selection: Record<TableId, boolean>;
  onToggle: (tab: TableId, checked: boolean) => void;
  /** 様式ではない出力（お客様サマリー・計算過程の別紙） */
  extras: readonly ExtraSheet[];
  /** 表をまとめて選ぶ。extras は様式ではない出力も含めるか */
  onSelectAll: (select: (tab: TableId) => boolean, extras: boolean) => void;
  judgmentName: string;
  isJudgmentTarget: (tab: TableId) => boolean;
  hasData: (tab: TableId) => boolean;
  /** 必須入力欄の未入力件数（記載対象でない表は0） */
  missingCountOf: (tab: TableId) => number;
  /** 「現在の表だけ」で刷るものの未入力件数 */
  currentMissing: number;
  onPrint: () => void;
  onClose: () => void;
}

/** 印刷の入口。何を刷るか・ページ番号を付けるかをここで決める。 */
export function PrintDialog({
  settings, onSettingsChange, currentLabel, selection, onToggle, extras, onSelectAll,
  judgmentName, isJudgmentTarget, hasData, missingCountOf, currentMissing, onPrint, onClose,
}: PrintDialogProps) {
  const selecting = settings.scope === 'selected';
  const count = TABS.filter((tab) => selection[tab.id]).length + extras.filter((extra) => extra.checked).length;

  const missing = selecting
    ? TABS.reduce((sum, tab) => sum + (selection[tab.id] ? missingCountOf(tab.id) : 0), 0)
    : currentMissing;

  const scopes: ReadonlyArray<{ value: PrintScope; label: string; note: string }> = [
    { value: 'current', label: '現在の表だけ', note: currentLabel },
    { value: 'selected', label: '表を選んで印刷', note: `${count}件を選択中` },
  ];
  const presets = [
    { label: '第２表の判定で選択', onClick: () => onSelectAll(isJudgmentTarget, false) },
    { label: '入力済みのみ', onClick: () => onSelectAll(hasData, TABS.some((tab) => hasData(tab.id))) },
    { label: '全選択', onClick: () => onSelectAll(() => true, true) },
    { label: '全解除', onClick: () => onSelectAll(() => false, false) },
  ];

  return (
    <Modal labelledBy="print-dialog-title" className="print-dialog" onClose={onClose}>
      <h2 id="print-dialog-title" className="check-title">印刷</h2>

      <div className="print-dialog__scopes" role="radiogroup" aria-label="印刷する範囲">
        {scopes.map((scope) => (
          <label key={scope.value} className="print-dialog__scope">
            <input
              type="radio"
              name="print.scope"
              checked={settings.scope === scope.value}
              onChange={() => onSettingsChange({ ...settings, scope: scope.value })}
            />
            <span className="print-dialog__name">{scope.label}</span>
            <span className="print-dialog__note">{scope.note}</span>
          </label>
        ))}
      </div>

      {selecting && (
        <div className="print-dialog__tables">
          <p className="print-dialog__judgment">第２表の判定結果：<strong>{judgmentName}</strong></p>
          <div className="print-dialog__presets">
            {presets.map((preset) => (
              <button key={preset.label} type="button" className="app-tool-btn" onClick={preset.onClick}>{preset.label}</button>
            ))}
          </div>
          {TABS.map((tab) => (
            <label key={tab.id} className="print-dialog__row">
              <input type="checkbox" checked={!!selection[tab.id]} onChange={(event) => onToggle(tab.id, event.target.checked)} />
              <span className="print-dialog__name">{tab.label}</span>
              <span className="print-dialog__note">{tab.subtitle}</span>
              <span className="print-dialog__marks">
                {isJudgmentTarget(tab.id) && <span className="print-dialog__target">記載対象</span>}
                {missingCountOf(tab.id) > 0
                  ? <span className="print-dialog__missing">必須未入力 {missingCountOf(tab.id)}件</span>
                  : !hasData(tab.id) && <span>未入力</span>}
              </span>
            </label>
          ))}
          <div className="print-dialog__extras">
            {extras.map((extra) => (
              <label key={extra.label} className="print-dialog__row">
                <input type="checkbox" checked={extra.checked} onChange={(event) => extra.onChange(event.target.checked)} />
                <span className="print-dialog__name">{extra.label}</span>
                <span className="print-dialog__note">{extra.note}</span>
                <span className="print-dialog__marks">様式ではありません</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {missing > 0 && (
        <p className="print-dialog__warning" role="status">
          印刷する表に必須の未入力が<strong>{missing}件</strong>あります。このままでも印刷できます。
        </p>
      )}

      <div className="print-dialog__footer">
        <label className="print-dialog__page-number">
          <input
            type="checkbox"
            checked={settings.pageNumbers}
            onChange={(event) => onSettingsChange({ ...settings, pageNumbers: event.target.checked })}
          />
          ページ番号を付ける
        </label>
        <button type="button" className="app-tool-btn" onClick={onClose}>キャンセル</button>
        <button type="button" className="app-tool-btn app-tool-btn-primary" onClick={onPrint} disabled={selecting && count === 0}>印刷</button>
      </div>
    </Modal>
  );
}
