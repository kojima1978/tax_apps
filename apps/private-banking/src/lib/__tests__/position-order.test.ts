import { expect, it } from "vitest";
import { restoreHiddenId } from "@/lib/position-order";

it("削除の取り消しを待つ明細を、元の位置へ戻して並びを組む", () => {
  expect(restoreHiddenId([3, 1, 4], [1, 2, 3, 4], 2)).toEqual([3, 1, 2, 4]);
  expect(restoreHiddenId([3, 2], [1, 2, 3], 1)).toEqual([1, 3, 2]);
  expect(restoreHiddenId([2, 1], [1, 2], undefined)).toEqual([2, 1]);
  expect(restoreHiddenId([2, 1], [1, 2], 9)).toEqual([2, 1]);
});
