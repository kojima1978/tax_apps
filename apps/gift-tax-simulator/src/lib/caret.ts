const NUMERIC_CHAR = /[0-9０-９.]/;

/** 先頭から caret までにある数字（小数点を含む）の個数 */
export const countDigitsBefore = (text: string, caret: number): number =>
    [...text.slice(0, caret)].filter((ch) => NUMERIC_CHAR.test(ch)).length;

/**
 * 整形後の文字列で、数字を count 個ぶん過ぎた位置。
 * カンマの手前で止める（後ろに置くと Backspace がカンマだけを消し、
 * 整形で戻って先へ進めなくなる）。
 */
export const caretAfterDigits = (formatted: string, count: number): number => {
    let rest = count;
    let position = 0;
    while (rest > 0 && position < formatted.length) {
        if (NUMERIC_CHAR.test(formatted[position])) rest -= 1;
        position += 1;
    }
    return position;
};

/**
 * カンマ整形で value が置き換わるとカーソルは末尾へ飛ぶ。途中を直しているときに、
 * 直前まで打っていた数字のすぐ後ろへ戻す。値を更新する前に change の中で呼ぶ。
 */
export const keepCaretOnFormat = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const input = event.target;
    const caret = input.selectionStart;
    const { isComposing } = event.nativeEvent as InputEvent;
    if (isComposing || caret === null || caret === input.value.length) return;

    const digits = countDigitsBefore(input.value, caret);
    requestAnimationFrame(() => {
        if (document.activeElement !== input) return;
        const position = caretAfterDigits(input.value, digits);
        input.setSelectionRange(position, position);
    });
};
