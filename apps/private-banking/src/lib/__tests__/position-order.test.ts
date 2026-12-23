import { expect, it } from "vitest";
import { moveSelectedRows, restoreHiddenIds } from "@/lib/position-order";

it("削除の取り消しを待つ明細を、元の位置へ戻して並びを組む", () => {
  expect(restoreHiddenIds([3, 1, 4], [1, 2, 3, 4], new Set([2]))).toEqual([3, 1, 2, 4]);
  expect(restoreHiddenIds([3, 2], [1, 2, 3], new Set([1]))).toEqual([1, 3, 2]);
  expect(restoreHiddenIds([2, 1], [1, 2], new Set())).toEqual([2, 1]);
  expect(restoreHiddenIds([2, 1], [1, 2], new Set([9]))).toEqual([2, 1]);
  expect(restoreHiddenIds([5, 4], [1, 2, 3, 4, 5], new Set([1, 2, 3]))).toEqual([1, 2, 3, 5, 4]);
});

it("選んだ行だけを、順番を保って1つずつ動かす", () => {
  const move = (rows: string, selected: string, direction: -1 | 1) => moveSelectedRows([...rows], (row) => selected.includes(row), direction)?.join("") ?? null;
  expect(move("abcd", "bc", -1)).toBe("bcad");
  expect(move("abcd", "bc", 1)).toBe("adbc");
  // 離れた行はそれぞれ1つずつ。端に着いた行は止まり、残りが詰まる。
  expect(move("abcd", "bd", -1)).toBe("badc");
  expect(move("abcd", "ac", -1)).toBe("acbd");
  expect(move("abcd", "ab", -1)).toBeNull();
  expect(move("abcd", "cd", 1)).toBeNull();
  expect(move("abcd", "", 1)).toBeNull();
});
