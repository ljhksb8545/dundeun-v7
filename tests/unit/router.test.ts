import { describe, expect, it } from "vitest";
import { parseHash } from "../../src/app/router";
import { resolveTheme } from "../../src/app/themeMode";

describe("화면 이동(#주소 읽기)", () => {
  it("빈 주소는 내 목표", () => expect(parseHash("")).toEqual({ tab: "goal", parts: [] }));
  it("하위 주소", () => expect(parseHash("#/explore/etf/0008S0")).toEqual({ tab: "explore", parts: ["etf", "0008S0"] }));
  it("설정", () => expect(parseHash("#/settings")).toEqual({ tab: "settings", parts: [] }));
  it("모르는 주소는 내 목표", () => expect(parseHash("#/abc")).toEqual({ tab: "goal", parts: [] }));
});

describe("화면 밝기", () => {
  it("자동은 시스템을 따른다", () => {
    expect(resolveTheme("auto", true)).toBe("dark");
    expect(resolveTheme("auto", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
  });
});
