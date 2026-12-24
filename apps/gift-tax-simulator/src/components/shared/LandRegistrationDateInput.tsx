import {
    LAND_SALE_REGISTRATION_MIN_DATE,
    isSupportedLandRegistrationDate,
    landSaleRegistrationRate,
    type TransactionType,
} from '@/lib/real-estate-tax';
import { INHERITANCE_REGISTRATION_MIN_DATE, INHERITANCE_REGISTRATION_EXEMPTION_END } from '@/lib/inheritance-registration';

export default function LandRegistrationDateInput({ value, onChange, type = 'purchase' }: {
    type?: TransactionType;
    value: string;
    onChange: (date: string) => void;
}) {
    const inheritance = type === 'inheritance';
    const supported = isSupportedLandRegistrationDate(value, type);
    const rate = !inheritance && supported ? landSaleRegistrationRate(value) : null;
    const inheritanceNote = supported && value > INHERITANCE_REGISTRATION_EXEMPTION_END
        ? '免税期限後の本則0.4％（現行法）。'
        : '令和9年3月31日まで、一筆ごとの取得持分相当額が100万円以下なら免税。';
    return (
        <div className="input-item">
            <label htmlFor="landRegistrationDate">土地登記予定日（必須）</label>
            <input
                id="landRegistrationDate"
                type="date"
                min={inheritance ? INHERITANCE_REGISTRATION_MIN_DATE : LAND_SALE_REGISTRATION_MIN_DATE}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                required
            />
            <small className="text-primary">
                {inheritance ? inheritanceNote : rate ? `適用税率: ${(rate.rate * 100).toFixed(1)}%（${rate.note}）` : '令和11年3月31日まで1.5%、以降は現行法上2%。売買による所有権移転登記の日で判定します。'}
            </small>
        </div>
    );
}
