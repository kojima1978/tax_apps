type CheckboxFieldProps = {
    checked: boolean;
    onChange: (checked: boolean) => void;
    label: string;
    description: string;
};

const CheckboxField = ({ checked, onChange, label, description }: CheckboxFieldProps) => (
    // 付けていない項目は印刷に出さない
    <div className={`input-item checkbox-item${checked ? "" : " no-print"}`}>
        <label className="checkbox-label">
            <input
                type="checkbox"
                checked={checked}
                onChange={(e) => onChange(e.target.checked)}
            />
            <span>
                {label}
                <small>{description}</small>
            </span>
        </label>
    </div>
);

export default CheckboxField;
