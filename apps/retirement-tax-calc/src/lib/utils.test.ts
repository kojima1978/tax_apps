import { describe, expect, it } from "vitest";
import { exportFileName, warekiStamp } from "./exportFileName";
import { formatDecimalInput, formatInputValue, formatIsoDateWareki, formatWareki, formatYen, parseFormattedNumber, toDigits } from "./utils";

describe("金額の入力", () => {
    it("全角数字・カンマ・数字以外の文字を整えてカンマ区切りにする", () => {
        expect(formatInputValue("３０００００００")).toBe("30,000,000");
        expect(formatInputValue("1,2345")).toBe("12,345");
        expect(formatInputValue("12万")).toBe("12");
        expect(formatInputValue("")).toBe("");
        expect(formatInputValue(null)).toBe("");
    });

    it("カンマ区切りを数値に戻す", () => {
        expect(parseFormattedNumber("30,000,000")).toBe(30_000_000);
        expect(parseFormattedNumber("３,０００")).toBe(3_000);
        expect(parseFormattedNumber("")).toBe(0);
        expect(parseFormattedNumber("abc")).toBe(0);
    });

    it("年数は数字だけを桁数まで残す", () => {
        expect(toDigits("３０", 2)).toBe("30");
        expect(toDigits("123", 2)).toBe("12");
        expect(toDigits("-3年", 2)).toBe("3");
        expect(toDigits("", 2)).toBe("");
    });

    it("倍率は小数点を1つ・小数2桁まで", () => {
        expect(formatDecimalInput("２．３")).toBe("2.3");
        expect(formatDecimalInput("2.")).toBe("2.");
        expect(formatDecimalInput(".5")).toBe("0.5");
        expect(formatDecimalInput("1.2.345")).toBe("1.23");
        expect(formatDecimalInput("")).toBe("");
    });

    it("formatYen", () => {
        expect(formatYen(2_932_123)).toBe("2,932,123円");
    });
});

describe("和暦", () => {
    it("改元日で元号が替わる", () => {
        expect(formatIsoDateWareki("2019-04-30")).toBe("平成31年4月30日");
        expect(formatIsoDateWareki("2019-05-01")).toBe("令和元年5月1日");
    });

    it("未入力・実在しない日は空", () => {
        expect(formatIsoDateWareki("")).toBe("");
        expect(formatIsoDateWareki("2026-02-30")).toBe("");
    });

    it("作成日は日本時間の暦日", () => {
        expect(formatWareki(new Date("2026-12-22T15:30:00Z"))).toBe("令和8年12月23日");
    });
});

describe("exportFileName", () => {
    it("和暦の日付印は日本時間で、元号年を2桁に揃える", () => {
        expect(warekiStamp(new Date("2026-10-04T15:30:00Z"))).toBe("R081005");
        expect(warekiStamp(new Date("2019-05-01T00:00:00+09:00"))).toBe("R010501");
    });

    it("名前が無ければ日付印とアプリ名だけ", () => {
        expect(exportFileName([], "pdf", new Date("2026-10-20T12:00:00+09:00"))).toBe("R081020_退職金税額計算.pdf");
    });

    it("ファイル名に使えない文字を落とし、_ は空白へ寄せる", () => {
        expect(exportFileName("山田/太郎_様", ".pdf", new Date("2026-10-20T12:00:00+09:00"))).toBe("R081020_山田太郎 様_退職金税額計算.pdf");
    });
});
