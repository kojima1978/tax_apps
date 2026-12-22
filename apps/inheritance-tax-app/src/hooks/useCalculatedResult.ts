import { useCallback, useState } from 'react';

/**
 * 計算結果を、計算に使った入力の署名と一緒に持つ。
 * 入力を直して計算し直していないあいだ isResultStale が true になる。
 *
 * @param currentSignature 今の入力の署名（計算に効く値だけを文字列にしたもの）
 */
export function useCalculatedResult<T>(currentSignature: string) {
  const [calculated, setCalculated] = useState<{ result: T; signature: string } | null>(null);

  const setResult = useCallback((result: T, signature: string) => setCalculated({ result, signature }), []);
  const clearResult = useCallback(() => setCalculated(null), []);

  return {
    result: calculated?.result ?? null,
    setResult,
    clearResult,
    isResultStale: calculated !== null && calculated.signature !== currentSignature,
  };
}
