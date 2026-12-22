type ToggleButtonGroupProps<T extends string> = {
    options: ReadonlyArray<{ value: T; label: string }>;
    selected: T;
    onChange: (value: T) => void;
    /** 何を選ぶボタンか（読み上げ用） */
    label: string;
    className?: string;
};

const ToggleButtonGroup = <T extends string>({
    options,
    selected,
    onChange,
    label,
    className = "mode-toggle",
}: ToggleButtonGroupProps<T>) => (
    <div className={`${className} no-print`} role="group" aria-label={label}>
        {options.map((opt) => (
            <button
                key={opt.value}
                type="button"
                className={`toggle-btn${selected === opt.value ? " active" : ""}`}
                aria-pressed={selected === opt.value}
                onClick={() => onChange(opt.value)}
            >
                {opt.label}
            </button>
        ))}
    </div>
);

export default ToggleButtonGroup;
