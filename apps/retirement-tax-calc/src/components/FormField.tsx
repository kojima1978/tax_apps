import { useId } from "react";

type FormFieldProps = {
    label: string;
    htmlFor?: string;
    /** 欄の下に出すエラー。欄の側は aria-describedby に `errorId` を渡す */
    error?: string;
    errorId?: string;
    className?: string;
    children: React.ReactNode;
};

const FormField = ({ label, htmlFor, error, errorId, className = "", children }: FormFieldProps) => {
    const labelId = useId();
    const groupProps = htmlFor ? {} : { role: "group", "aria-labelledby": labelId };

    return (
        <div className={`input-item ${className}`} {...groupProps}>
            {htmlFor
                ? <label className="field-label" htmlFor={htmlFor}>{label}</label>
                : <span className="field-label" id={labelId}>{label}</span>}
            {children}
            {error && <p className="field-error" id={errorId} role="alert">{error}</p>}
        </div>
    );
};

export default FormField;
