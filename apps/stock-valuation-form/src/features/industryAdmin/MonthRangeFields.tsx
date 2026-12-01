import { monthRangeError, type MonthRange } from './monthRange';

export function MonthRangeFields({ value, onChange, disabled = false, label }: {
  value: MonthRange;
  onChange: (range: MonthRange) => void;
  disabled?: boolean;
  label: string;
}) {
  const error = monthRangeError(value);
  return (
    <fieldset className="admin-month-range" disabled={disabled}>
      <legend>{label}</legend>
      <div className="admin-prompt-actions">
        <label className="admin-label">
          対象月
          <select className="admin-select" value={value.mode} onChange={e => onChange({ ...value, mode: e.target.value as MonthRange['mode'] })}>
            <option value="all">公表済みの全月</option>
            <option value="range">期間を指定</option>
          </select>
        </label>
        {value.mode === 'range' && <>
          <label className="admin-label">開始月
            <input type="month" className="admin-input" value={value.from} onInput={e => onChange({ ...value, from: e.currentTarget.value })} />
          </label>
          <label className="admin-label">終了月
            <input type="month" className="admin-input" value={value.to} onInput={e => onChange({ ...value, to: e.currentTarget.value })} />
          </label>
        </>}
      </div>
      {error && <p className="admin-note" role="alert">{error}</p>}
    </fieldset>
  );
}
