interface RadioOption<T extends string | boolean> {
  value: T;
  label: string;
  description?: string;
}

interface RadioGroupProps<T extends string | boolean> {
  name: string;
  legend: string;
  options: readonly RadioOption<T>[];
  selected: T;
  onSelect: (value: T) => void;
  /** 並べ方（grid の列数） */
  columnsClass: string;
}

/** 押せる枠を並べた択一の選択 */
export function RadioGroup<T extends string | boolean>({
  name,
  legend,
  options,
  selected,
  onSelect,
  columnsClass,
}: RadioGroupProps<T>) {
  return (
    <fieldset className="mb-5">
      <legend className="mb-2 text-sm font-medium text-gray-700">{legend}</legend>
      <div className={`grid gap-2 ${columnsClass}`}>
        {options.map(({ value, label, description }) => (
          <label key={String(value)} className="relative cursor-pointer">
            <input
              type="radio"
              name={name}
              checked={selected === value}
              onChange={() => onSelect(value)}
              className="peer sr-only"
            />
            <span className="flex h-full min-h-11 flex-col items-center justify-center rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-center text-sm text-gray-700 transition-colors hover:border-green-500 hover:bg-green-50 peer-checked:border-green-700 peer-checked:bg-green-50 peer-checked:font-bold peer-checked:text-green-900 peer-checked:ring-1 peer-checked:ring-green-700 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-green-700">
              {label}
              {description && <span className="text-xs font-normal text-gray-600">{description}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
