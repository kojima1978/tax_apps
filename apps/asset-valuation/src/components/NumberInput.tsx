import { useLayoutEffect, useRef, useState } from 'react';
import { formatYen } from '@/utils/formatters';
import { caretFromRight, parseNumberText } from '@/utils/numberText';

interface Props {
  value: number;
  /** 値が変わったときだけ呼ぶ（取込の行は変更で確認済みになるので、通り抜けただけでは呼ばない） */
  onChange: (value: number) => void;
  className: string;
  id?: string;
  ariaLabel?: string;
  /** Enter での縦移動と、エラー一覧からの移動先に使う列名 */
  dataCol?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

/** 金額・年数の入力欄。入力中もカンマ区切りで、全角数字や貼り付けた「¥1,000」も受け取る */
export function NumberInput({ value, onChange, className, id, ariaLabel, dataCol, onKeyDown }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  // 入力中の表示。入力していない間は value をそのまま整形して出す
  const [text, setText] = useState<string | null>(null);
  const caret = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (caret.current === null) return;
    ref.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  const commit = (el: HTMLInputElement) => {
    const parsed = parseNumberText(el.value);
    const right = el.value.slice(el.selectionStart ?? el.value.length);
    caret.current = caretFromRight(parsed.text, right.normalize('NFKC').replace(/\D/g, '').length);
    setText(parsed.text);
    if (parsed.value !== value) onChange(parsed.value);
  };

  /** カンマの隣で消したときは、カンマではなくその先の数字を消す */
  const skipComma = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const at = el.selectionStart;
    if (at === null || at !== el.selectionEnd) return;
    if (e.key === 'Backspace' && el.value[at - 1] === ',') el.setSelectionRange(at - 1, at - 1);
    if (e.key === 'Delete' && el.value[at] === ',') el.setSelectionRange(at + 1, at + 1);
  };

  return (
    <input
      ref={ref}
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={text ?? (value ? formatYen(value) : '')}
      onChange={(e) => {
        // 日本語入力の変換中に整形すると文字が重複するので、確定してから直す
        if ((e.nativeEvent as InputEvent).isComposing) setText(e.target.value);
        else commit(e.target);
      }}
      onCompositionEnd={(e) => commit(e.currentTarget)}
      onBlur={() => setText(null)}
      onKeyDown={(e) => {
        skipComma(e);
        onKeyDown?.(e);
      }}
      data-col={dataCol}
      aria-label={ariaLabel}
      className={className}
    />
  );
}
