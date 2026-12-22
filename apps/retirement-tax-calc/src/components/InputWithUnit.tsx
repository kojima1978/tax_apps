import { type InputHTMLAttributes } from "react";

type InputWithUnitProps = InputHTMLAttributes<HTMLInputElement> & {
    unit: string;
};

/** 数値の入力欄＋単位。スピナーの付く type="number" は使わず、テンキーだけ inputMode で出す */
const InputWithUnit = ({ unit, onFocus, className = "", ...inputProps }: InputWithUnitProps) => {
    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
        e.target.select();
        onFocus?.(e);
    };

    return (
        <div className={`input-with-unit ${className}`}>
            <input type="text" inputMode="numeric" autoComplete="off" {...inputProps} onFocus={handleFocus} />
            <span className="unit">{unit}</span>
        </div>
    );
};

export default InputWithUnit;
