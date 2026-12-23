import {
    LAND_SALE_REGISTRATION_MIN_DATE,
    isSupportedLandRegistrationDate,
    landSaleRegistrationRate,
} from '@/lib/real-estate-tax';

export default function LandRegistrationDateInput({ value, onChange }: {
    value: string;
    onChange: (date: string) => void;
}) {
    const rate = isSupportedLandRegistrationDate(value) ? landSaleRegistrationRate(value) : null;
    return (
        <div className="input-item">
            <label htmlFor="landRegistrationDate">土地登記予定日（必須）</label>
            <input
                id="landRegistrationDate"
                type="date"
                min={LAND_SALE_REGISTRATION_MIN_DATE}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                required
            />
            <small className="text-primary">
                {rate ? `適用税率: ${(rate.rate * 100).toFixed(1)}%（${rate.note}）` : '令和11年3月31日まで1.5%、以降は現行法上2%。売買による所有権移転登記の日で判定します。'}
            </small>
        </div>
    );
}
