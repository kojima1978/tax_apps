import DisabledSectionNotice from '@/components/shared/DisabledSectionNotice';
import FormattedNumberInput from '@/components/shared/FormattedNumberInput';
import ShareInput from '@/components/shared/ShareInput';

type LandInputProps = {
    disabled: boolean;
    /** 計算対象に加える（対象外のときの案内から押す） */
    onEnable: () => void;
    resValuation: string;
    resArea: string;
    otherValuation: string;
    onResValuationChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onResAreaChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onOtherValuationChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    shareNumerator: string;
    shareDenominator: string;
    onShareNumeratorChange: (v: string) => void;
    onShareDenominatorChange: (v: string) => void;
    children?: React.ReactNode;
};

const LandInput = ({
    disabled,
    onEnable,
    resValuation,
    resArea,
    otherValuation,
    onResValuationChange,
    onResAreaChange,
    onOtherValuationChange,
    shareNumerator,
    shareDenominator,
    onShareNumeratorChange,
    onShareDenominatorChange,
    children,
}: LandInputProps) => (
    <div className={`re-column ${disabled ? 'disabled' : ''}`}>
        <h3 className="re-column-title">土地の情報</h3>
        {disabled && (
            <DisabledSectionNotice target="土地" onEnable={onEnable} />
        )}

        <div className="land-subsection">
            <h4 className="land-subsection-title">宅地等（宅地・宅地比準土地）</h4>
            <FormattedNumberInput
                label="固定資産税評価額"
                placeholder="例: 15,000,000"
                value={resValuation}
                onChange={onResValuationChange}
                disabled={disabled}
            />
            <FormattedNumberInput
                label="土地面積 (m²)"
                placeholder="例: 100.00"
                value={resArea}
                onChange={onResAreaChange}
                disabled={disabled}
                hint="※税額軽減の計算に使用"
                decimal
            />
        </div>

        <div className="land-subsection">
            <h4 className="land-subsection-title other">その他（宅地等以外）</h4>
            <FormattedNumberInput
                label="固定資産税評価額"
                placeholder="例: 5,000,000"
                value={otherValuation}
                onChange={onOtherValuationChange}
                disabled={disabled}
            />
        </div>

        {children}
        <ShareInput
            numerator={shareNumerator}
            denominator={shareDenominator}
            onNumeratorChange={onShareNumeratorChange}
            onDenominatorChange={onShareDenominatorChange}
            disabled={disabled}
        />
    </div>
);

export default LandInput;
