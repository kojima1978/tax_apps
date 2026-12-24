import type { Dispatch, SetStateAction } from 'react';
import { emptyInheritanceParcel, type InheritanceParcelDraft } from '@/lib/inheritance-registration';
import { formatInputValue } from '@/lib/utils';
import DisabledSectionNotice from './DisabledSectionNotice';
import FormattedNumberInput from './FormattedNumberInput';
import LandRegistrationDateInput from './LandRegistrationDateInput';

type Props = {
    enabled: boolean;
    onEnable: () => void;
    rows: InheritanceParcelDraft[];
    setRows: Dispatch<SetStateAction<InheritanceParcelDraft[]>>;
    date: string;
    setDate: (date: string) => void;
    bothInherited: boolean;
    sameApplication: boolean;
    setSameApplication: (value: boolean) => void;
};

export default function InheritanceLandInput({ enabled, onEnable, rows, setRows, date, setDate, bothInherited, sameApplication, setSameApplication }: Props) {
    const update = (index: number, patch: Partial<InheritanceParcelDraft>) =>
        setRows(previous => previous.map((row, i) => i === index ? { ...row, ...patch } : row));
    return (
        <div className={`re-column ${enabled ? '' : 'disabled'}`}>
            <h3 className="re-column-title">相続する土地の情報</h3>
            {!enabled ? <DisabledSectionNotice target="土地" onEnable={onEnable} /> : <>
                <LandRegistrationDateInput type="inheritance" value={date} onChange={setDate} />
                <small>個人の相続による移転登記（相続人への遺贈を含む）。1申請分を一筆ずつ入力してください。</small>
                {rows.map((row, index) => (
                    <div className="land-subsection" key={index}>
                        <h4 className="land-subsection-title">土地 {index + 1}筆目</h4>
                        <FormattedNumberInput label={`土地${index + 1}の全体評価額`} placeholder="例: 800,000" value={row.valuation}
                            onChange={e => update(index, { valuation: formatInputValue(e.target.value) })} />
                        <div className="input-item share-input-row">
                            <label>取得持分</label>
                            <div className="share-fraction">
                                <input type="number" min="1" step="1" aria-label={`土地${index + 1}の持分 分子`} value={row.numerator} onChange={e => update(index, { numerator: e.target.value })} />
                                <span>/</span>
                                <input type="number" min="1" step="1" aria-label={`土地${index + 1}の持分 分母`} value={row.denominator} onChange={e => update(index, { denominator: e.target.value })} />
                            </div>
                        </div>
                        {rows.length > 1 && <button type="button" className="btn-input-helper" aria-label={`土地${index + 1}を削除`} onClick={() => setRows(previous => previous.filter((_, i) => i !== index))}>この土地を削除</button>}
                    </div>
                ))}
                <button type="button" className="btn-input-helper" onClick={() => setRows(previous => [...previous, emptyInheritanceParcel()])}>＋ 土地を追加</button>
                {bothInherited && <div className="input-item">
                    <label className="checkbox-label">
                        <input type="checkbox" checked={sameApplication} onChange={e => setSameApplication(e.target.checked)} />
                        土地と建物を同一の相続登記申請書で申請
                    </label>
                    <small>チェックなしは別申請。端数・最低税額は申請ごとに計算します。</small>
                </div>}
                <small>別申請の土地は別々に試算。合計額の引用はできません。未登記のまま死亡した中間相続人の免税等は別途確認してください。</small>
            </>}
        </div>
    );
}
