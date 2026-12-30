import { describe, expect, it } from "vitest";
import { CLIENT_LIST_DEFAULT, initialClientListState, parseClientListState } from "@/lib/client-list-state";

const saved = { query: "山田", quality: "critical", staffId: 3, sort: "net-worth-desc", pageSize: 50, index: 4 } as const;

describe("顧客一覧の状態の復元", () => {
  it("保存した条件をそのまま戻す", () => {
    expect(parseClientListState(JSON.stringify(saved))).toEqual(saved);
  });

  it("無い・壊れた保存値は既定にする", () => {
    for (const raw of [null, "", "{", "1", "null"]) expect(parseClientListState(raw)).toEqual(CLIENT_LIST_DEFAULT);
  });

  it("今は無い選択肢は、その項目だけ既定に戻す", () => {
    expect(parseClientListState(JSON.stringify({ ...saved, sort: "id", pageSize: 7, staffId: -1, index: -2 })))
      .toEqual({ ...saved, sort: "code", pageSize: 25, staffId: null, index: 0 });
  });

  it("URL で別の担当者を指定されたら、残っていた検索語と確認状況は使わない", () => {
    expect(initialClientListState(JSON.stringify(saved), 9)).toEqual({ ...saved, query: "", quality: "all", staffId: 9, index: 0 });
    expect(initialClientListState(JSON.stringify(saved), 3)).toEqual(saved);
    expect(initialClientListState(JSON.stringify(saved), null)).toEqual(saved);
  });
});
