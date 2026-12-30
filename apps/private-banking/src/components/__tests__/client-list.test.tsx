// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClientList } from "@/components/client-list";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const clients = [
  { id: 1, name: "テスト顧客A", clientCode: "PB-001", nameKana: "", assignedStaff: "", relatedCompany: "", latestFiscalYear: 2026 },
  { id: 2, name: "テスト顧客B", clientCode: "PB-002", nameKana: "", assignedStaff: "", relatedCompany: "", latestFiscalYear: 2026 },
];
const portfolio = { household: clients[0], snapshots: [{ positions: [{ id: 1 }, { id: 2 }] }, { positions: [{ id: 3 }] }] };
const response = (data: unknown, ok = true) => ({ ok, json: async () => data });
/** 検索欄。表示件数の select も combobox になるので、名前で絞って取る。 */
const searchBox = () => screen.getByRole("combobox", { name: "顧客を検索" }) as HTMLInputElement;
const rowCount = () => document.querySelectorAll(".client-list-row").length;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  push.mockReset();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  fetchMock = vi.fn().mockResolvedValueOnce(response(clients)).mockResolvedValueOnce(response(portfolio));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function openDelete() {
  render(<ClientList />);
  const trigger = await screen.findByRole("button", { name: "テスト顧客Aの操作" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("menuitem", { name: "顧客を削除" }));
  return screen.findByRole("alertdialog");
}

describe("顧客一覧からの削除", () => {
  it("最新の件数と削除範囲を確認し、コード不一致とキャンセルでは削除しない", async () => {
    const dialog = await openDelete();
    expect(push).not.toHaveBeenCalled();
    expect(within(dialog).getByText("2年度")).toBeTruthy();
    expect(within(dialog).getByText("3件")).toBeTruthy();
    expect(within(dialog).getByText("この顧客のすべての年度・明細が削除されます")).toBeTruthy();
    const input = within(dialog).getByRole("textbox");
    // 確認画面は fetch の後に出るので、DOM が見えた時点ではまだ見出しへフォーカスを移す useEffect が走っていない。
    // act() の外で起きた更新は findByRole が先に解決しうるため、フォーカスの確認は waitFor で待つ。
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole("heading")));
    fireEvent.change(input, { target: { value: "PB-002" } });
    expect((within(dialog).getByRole("button", { name: "顧客を削除" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(dialog.querySelector("form")!);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "テスト顧客Aの操作" }));
    expect(screen.getByRole("link", { name: /テスト顧客A/ })).toBeTruthy();
  });

  it("成功した対象だけを除外し、検索条件を維持して検索欄へ戻る", async () => {
    fetchMock.mockResolvedValueOnce(response({ ok: true }));
    const dialog = await openDelete();
    fireEvent.change(searchBox(), { target: { value: "テスト顧客" } });
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "pb-001" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "顧客を削除" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(fetchMock.mock.calls[2][1]).toMatchObject({ method: "DELETE", body: JSON.stringify({ id: 1, confirmationClientCode: "pb-001" }) });
    expect(screen.queryByRole("link", { name: /テスト顧客A/ })).toBeNull();
    expect(screen.getByRole("link", { name: /テスト顧客B/ })).toBeTruthy();
    expect(searchBox().value).toBe("テスト顧客");
    expect(document.activeElement).toBe(searchBox());
    expect(screen.getByRole("status").textContent).toContain("テスト顧客Aを削除しました");
  });

  it("削除失敗時は一覧と確認画面を残してエラーを表示する", async () => {
    fetchMock.mockResolvedValueOnce(response({ error: "削除に失敗しました" }, false));
    const dialog = await openDelete();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "PB-001" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "顧客を削除" }));
    expect(await within(dialog).findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("link", { name: /テスト顧客A/ })).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "顧客を削除" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("確認情報を取得できないときは削除を開始しない", async () => {
    fetchMock.mockReset().mockResolvedValueOnce(response(clients)).mockRejectedValueOnce(new Error("接続できません"));
    render(<ClientList />);
    fireEvent.click(await screen.findByRole("button", { name: "テスト顧客Aの操作" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "顧客を削除" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("送信中の二重削除を防ぎ、最後の検索結果を削除しても条件を保持する", async () => {
    let finish!: (value: ReturnType<typeof response>) => void;
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const dialog = await openDelete();
    fireEvent.change(searchBox(), { target: { value: "PB-001" } });
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "PB-001" } });
    fireEvent.submit(dialog.querySelector("form")!);
    fireEvent.submit(dialog.querySelector("form")!);
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("alertdialog")).toBe(dialog);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect((within(dialog).getByRole("button", { name: "キャンセル" }) as HTMLButtonElement).disabled).toBe(true);
    finish(response({ ok: true }));
    await screen.findByText("該当する顧客がありません");
    expect(searchBox().value).toBe("PB-001");
    fireEvent.change(searchBox(), { target: { value: "" } });
    expect(screen.getByRole("link", { name: /テスト顧客B/ })).toBeTruthy();
  });
});

describe("顧客一覧の表示", () => {
  it("警告専用ボタンから内容と修正先を表示し、閉じると元のボタンへ戻る", async () => {
    fetchMock.mockReset().mockResolvedValue(response([
      { ...clients[0], qualityIssues: [
        { code: "birth-date-missing", label: "生年月日未登録", severity: "warning", href: "profile" },
        { code: "tax-recalculation-required", label: "相続税の再計算が必要", severity: "critical", href: "tax" },
      ] }, clients[1],
    ]));
    render(<ClientList />);
    const opener = await screen.findByRole("button", { name: "テスト顧客Aの確認事項を表示（相続税の再計算が必要ほか1件）" });
    expect(opener.textContent).toBe("相続税の再計算ほか1件");
    expect(opener.closest("a")).toBeNull();
    expect(screen.queryByRole("button", { name: /テスト顧客Bの確認事項/ })).toBeNull();
    expect(screen.queryByRole("link", { name: "データ品質" })).toBeNull();
    fireEvent.change(searchBox(), { target: { value: "顧客A" } });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "テスト顧客Aの確認事項" });
    expect(within(dialog).getByText("PB-001・2026年度")).toBeTruthy();
    const links = within(dialog).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/customers/1/tax", "/customers/1/profile"]);
    expect(links[0].getAttribute("aria-label")).toBe("相続税の再計算が必要：修正画面を開く");
    expect(push).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(searchBox().value).toBe("顧客A");
  });

  it("使う頻度の低いバックアップ・データ復元・共通設定は「その他」にだけ置く", async () => {
    render(<ClientList />);
    const trigger = await screen.findByRole("button", { name: "その他" });
    expect(screen.queryByRole("link", { name: "バックアップ" })).toBeNull();
    fireEvent.click(trigger);
    expect(screen.queryByRole("menuitem", { name: "データ品質" })).toBeNull();
    for (const name of ["共通設定", "バックアップ", "データ復元"]) expect(screen.getByRole("menuitem", { name })).toBeTruthy();
  });

  it("顧客追加モーダルはEscapeで閉じ、追加ボタンへフォーカスを戻す", async () => {
    fetchMock.mockReset().mockResolvedValueOnce(response(clients)).mockResolvedValueOnce(response([]));
    render(<ClientList />);
    const opener = await screen.findByRole("button", { name: "顧客を追加" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "顧客を追加" });
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole("textbox", { name: "顧客名" })));
    fireEvent.keyDown(dialog.closest(".modal-layer")!, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("操作メニューから顧客の各画面を直接開ける", async () => {
    render(<ClientList />);
    fireEvent.click(await screen.findByRole("button", { name: "テスト顧客Aの操作" }));
    const menu = screen.getByRole("menu", { name: "テスト顧客Aの操作" });
    // 並びはサイドバー（sectionLabels）と同じ順。
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["本人情報", "資産・負債の登録・編集", "財産目録・分割案", "貸借対照表", "顧客を削除"]);
    expect(within(menu).getByRole("menuitem", { name: "本人情報" }).getAttribute("href")).toBe("/customers/1/profile");
    expect(document.activeElement).toBe(within(menu).getByRole("menuitem", { name: "本人情報" }));
  });

  it("関連法人を行に出し、その名称で検索できる", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([
      { ...clients[0], relatedCompany: "株式会社テスト商店" },
      clients[1],
    ])));
    render(<ClientList />);
    expect((await screen.findByText("株式会社テスト商店")).className).toBe("client-list-company");
    fireEvent.change(searchBox(), { target: { value: "テスト商店" } });
    expect(rowCount()).toBe(1);
    expect(screen.getByRole("link", { name: /テスト顧客A/ })).toBeTruthy();
  });

  it("件数を画面に出し、検索中は全件数も添える", async () => {
    render(<ClientList />);
    // 全件が同じ年度のときは年度が1回だけ付く（下の「年度」のテストを参照）。
    expect((await screen.findByText("全2件・すべて2026年度")).className).toBe("client-count");
    fireEvent.change(searchBox(), { target: { value: "PB-002" } });
    expect(screen.getByText("1件（全2件中）・すべて2026年度")).toBeTruthy();
  });

  it("確認状況で絞り込んだ件数と条件名を表示する", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([
      { ...clients[0], qualityIssues: [{ code: "assets-missing", label: "資産明細なし", severity: "critical", href: "positions" }] },
      { ...clients[1], qualityIssues: [] },
    ])));
    render(<ClientList />);
    await screen.findByRole("link", { name: /テスト顧客A/ });
    fireEvent.change(screen.getByRole("combobox", { name: "顧客の確認状況" }), { target: { value: "critical" } });
    expect(screen.getByText("重要な不備・1件（全2件中）・すべて2026年度")).toBeTruthy();
    expect(rowCount()).toBe(1);
  });

  it("担当者を1人も登録していなければ「担当者未設定」を出さない", async () => {
    render(<ClientList />);
    await screen.findByRole("link", { name: /テスト顧客A/ });
    expect(screen.queryByText("担当者未設定")).toBeNull();
  });

  it("誰か1人でも担当者が付いていれば、空いている行に「担当者未設定」を出す", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([{ ...clients[0], assignedStaff: "佐藤" }, clients[1]])));
    render(<ClientList />);
    await screen.findByRole("link", { name: /テスト顧客A/ });
    expect(document.querySelector(".client-list-row .client-list-staff")?.textContent).toBe("担当 佐藤");
    expect(screen.getAllByText("担当者未設定")).toHaveLength(1);
  });

  it("カナが空でも関連法人は同じ列に出る（列ごとに幅を持つので頭がずれない）", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([
      { ...clients[0], nameKana: "", relatedCompany: "株式会社テスト商店" },
    ])));
    render(<ClientList />);
    expect((await screen.findByText("株式会社テスト商店")).className).toBe("client-list-company");
    expect(document.querySelector(".client-list-row .client-list-kana")?.textContent).toBe("");
  });

  it("全員が同じ年度なら行には出さず、件数の横へ1回だけ出す", async () => {
    render(<ClientList />);
    await screen.findByRole("link", { name: /テスト顧客A/ });
    expect(document.querySelectorAll(".client-list-year")).toHaveLength(0);
  });

  it("年度がばらついていれば行ごとに出し、件数には添えない", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([clients[0], { ...clients[1], latestFiscalYear: null }])));
    render(<ClientList />);
    expect((await screen.findByText("全2件")).className).toBe("client-count");
    expect(screen.getByText("2026年度")).toBeTruthy();
    expect(screen.getByText("年度なし")).toBeTruthy();
  });
});

describe("顧客一覧の印刷", () => {
  it("隠れているページの該当者も出し、検索語を添えて、印刷後は元へ戻す", async () => {
    const many = Array.from({ length: 31 }, (_, index) => ({ ...clients[0], id: index + 1, clientCode: `P-${index + 1}`, name: index === 30 ? "別の人" : `印刷顧客${index + 1}` }));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(many)));
    render(<ClientList />);
    await waitFor(() => expect(rowCount()).toBe(25));
    fireEvent.change(searchBox(), { target: { value: "印刷顧客" } });
    expect(rowCount()).toBe(25);
    window.dispatchEvent(new Event("beforeprint"));
    expect(rowCount()).toBe(30);
    expect(document.querySelector(".client-count")!.textContent).toContain("検索：印刷顧客・30件（全31件中）");
    // 繰り返す見出しの中のボタンは2ページ目以降に描かれないので、印刷中は文字だけにする
    const head = document.querySelector(".client-list-head")!;
    expect(head.querySelectorAll("button")).toHaveLength(0);
    for (const label of ["コード", "顧客名", "純資産", "最終更新", "確認事項"]) expect(head.textContent).toContain(label);
    window.dispatchEvent(new Event("afterprint"));
    await waitFor(() => expect(rowCount()).toBe(25));
    expect(head.querySelectorAll("button").length).toBeGreaterThan(0);
    expect(document.querySelector(".client-count")!.textContent).not.toContain("検索：");
  });
});

describe("顧客一覧の並べ替えと条件", () => {
  const critical = { code: "assets-missing", label: "資産明細なし", severity: "critical", href: "positions" };
  const rows = [
    { ...clients[0], netWorth: 100, latestUpdatedAt: "2026-03-01T00:00:00Z", qualityIssues: [] },
    { ...clients[1], netWorth: 300, latestUpdatedAt: "2026-01-01T00:00:00Z", qualityIssues: [critical] },
  ];
  const names = () => [...document.querySelectorAll(".client-list-row .client-list-name")].map((element) => element.textContent);
  beforeEach(() => { vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(rows))); });

  it("見出しを押すとその列で並び、表示順の欄とそろう", async () => {
    render(<ClientList />);
    const heading = await screen.findByRole("button", { name: "純資産：純資産の多い順に並べる" });
    fireEvent.click(heading);
    expect(names()).toEqual(["テスト顧客B", "テスト顧客A"]);
    expect(heading.getAttribute("aria-pressed")).toBe("true");
    expect((screen.getByRole("combobox", { name: "顧客一覧の表示順" }) as HTMLSelectElement).value).toBe("net-worth-desc");
    fireEvent.click(screen.getByRole("button", { name: "最終更新：最終更新の新しい順に並べる" }));
    expect(names()).toEqual(["テスト顧客A", "テスト顧客B"]);
  });

  it("0件になっても、条件をまとめて解除して全件へ戻れる", async () => {
    render(<ClientList />);
    await screen.findByRole("link", { name: /テスト顧客A/ });
    expect(screen.queryByRole("button", { name: "条件を解除" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^重要な不備/ }));
    fireEvent.change(searchBox(), { target: { value: "顧客A" } });
    expect(rowCount()).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "条件を解除" }));
    expect(rowCount()).toBe(2);
    expect(searchBox().value).toBe("");
    expect(document.activeElement).toBe(searchBox());
  });

  it("状況のカードをもう一度押すと絞り込みを外す", async () => {
    render(<ClientList />);
    const card = await screen.findByRole("button", { name: /^重要な不備/ });
    fireEvent.click(card);
    expect(rowCount()).toBe(1);
    fireEvent.click(card);
    expect(rowCount()).toBe(2);
  });

  it("顧客を開いて戻っても検索語と並びが残り、検索語は URL に載せない", async () => {
    const first = render(<ClientList />);
    await screen.findByRole("link", { name: /テスト顧客A/ });
    fireEvent.change(searchBox(), { target: { value: "顧客B" } });
    fireEvent.change(screen.getByRole("combobox", { name: "顧客一覧の表示順" }), { target: { value: "quality" } });
    expect(window.location.search).toBe("");
    first.unmount();
    render(<ClientList />);
    await screen.findByRole("link", { name: /テスト顧客B/ });
    expect(searchBox().value).toBe("顧客B");
    expect(rowCount()).toBe(1);
    expect((screen.getByRole("combobox", { name: "顧客一覧の表示順" }) as HTMLSelectElement).value).toBe("quality");
  });

  it("1ページに収まる件数なら、表示件数とページ送りを出さない", async () => {
    render(<ClientList />);
    await screen.findByRole("link", { name: /テスト顧客A/ });
    expect(screen.queryByRole("combobox", { name: "表示件数" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "顧客一覧のページ切り替え" })).toBeNull();
  });
});

describe("顧客一覧のページ切り替え", () => {
  const many = Array.from({ length: 30 }, (_, index) => ({
    id: index + 1, name: `顧客${index + 1}`, clientCode: `PB-${String(index + 1).padStart(3, "0")}`,
    nameKana: "", assignedStaff: "", relatedCompany: "", latestFiscalYear: 2026,
  }));

  beforeEach(() => { vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(many))); });

  it("既定は25件までにし、残りは次のページへ送る", async () => {
    render(<ClientList />);
    await waitFor(() => expect(rowCount()).toBe(25));
    expect(screen.getByText("30件中 1〜25件目")).toBeTruthy();
    expect(screen.getByText("1 / 2ページ")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    expect(rowCount()).toBe(5);
    expect(screen.getByText("30件中 26〜30件目")).toBeTruthy();
    expect(screen.getByRole("link", { name: /顧客30/ })).toBeTruthy();
  });

  it("表示件数を増やすと1ページに収まる", async () => {
    render(<ClientList />);
    await waitFor(() => expect(rowCount()).toBe(25));
    fireEvent.change(screen.getByRole("combobox", { name: "表示件数" }), { target: { value: "50" } });
    expect(rowCount()).toBe(30);
    expect(screen.getByText("1 / 1ページ")).toBeTruthy();
  });

  it("検索で絞り込むと1ページ目に戻す", async () => {
    render(<ClientList />);
    await waitFor(() => expect(rowCount()).toBe(25));
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    expect(screen.getByText("2 / 2ページ")).toBeTruthy();
    fireEvent.change(searchBox(), { target: { value: "顧客1" } });
    expect(screen.getByText("1 / 1ページ")).toBeTruthy();
  });
});
