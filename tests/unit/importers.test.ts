// S3: 엑셀·붙여넣기 5종·열 고르기·같은 코드 합치기·미리보기·자동완성
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { importExcel } from "../../src/importers/excelImport";
import { parseTable, textToTable } from "../../src/importers/table";
import { applyHoldings, countByStatus, diffHoldings, resolveRows } from "../../src/importers/applyImport";
import { buildIndex, findByName, searchEtfs, toChosung } from "../../src/importers/etfSearch";
import type { Holding } from "../../src/domain/types";
import { BIG, REAL } from "./fixtures/etfs";

const index = buildIndex(REAL);

/** 미래에셋 HTS 잔고 저장 파일과 비슷한 모양(제목 줄·빈 줄·합계 줄·예수금 줄 포함) */
function fakeMiraeXlsx(): ArrayBuffer {
  const aoa = [
    ["주식잔고", "", "", "", "", "", "", ""],
    ["계좌번호", "123-45-678901", "", "예수금", "1,234,567", "", "", ""],
    [],
    ["종목명", "종목코드", "잔고수량", "주문가능수량", "평균단가", "현재가", "평가금액", "평가손익"],
    ["TIGER 미국배당다우존스타겟데일리커버드콜", "0008S0", "4,577", "4,577", "8,742", "9,840", "45,037,680", "5,025,546"],
    ["KODEX 200", 69500, 10, 10, 30000, 33000, 330000, 30000],
    ["TIGER 미국배당다우존스타겟데일리커버드콜", "0008S0", "100", "100", "10,000", "9,840", "984,000", "-16,000"],
    ["합계", "", "", "", "", "", "46,351,680", ""],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "잔고");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

describe("엑셀 올리기", () => {
  it("미래에셋 형식: 머리글 자동 찾기, 합계 줄 건너뛰기, 예수금, 앞자리 0 보존", () => {
    const r = importExcel(fakeMiraeXlsx(), "잔고.xlsx");
    expect(r.needsColumnPick).toBe(false);
    expect(r.headerIndex).toBe(3);
    expect(r.cash).toBe(1_234_567);
    expect(r.rows.map((x) => x.code)).toEqual(["0008S0", "069500", "0008S0"]);
    expect(r.rows[0]).toMatchObject({ qty: 4577, avgPrice: 8742, curPrice: 9840, value: 45_037_680 });
    expect(r.skipped.some((s) => s.includes("합계"))).toBe(true);
  });
  it("같은 코드는 합치고 이름은 목록의 정식 이름으로", () => {
    const r = importExcel(fakeMiraeXlsx(), "잔고.xlsx");
    const rows = resolveRows(r.rows, index, "dc");
    expect(rows).toHaveLength(2);
    const cc = rows.find((h) => h.code === "0008S0")!;
    expect(cc.qty).toBe(4677);
    expect(cc.avgPrice).toBe(Math.round((4577 * 8742 + 100 * 10000) / 4677));
  });
  it("CSV(CP949 대신 UTF-8)도 읽는다", () => {
    const csv = "종목명,종목코드,보유수량,매입단가\nKODEX 200,069500,3,30000\n";
    const r = importExcel(new TextEncoder().encode(csv).buffer as ArrayBuffer, "a.csv");
    expect(r.rows).toEqual([expect.objectContaining({ code: "069500", qty: 3, avgPrice: 30000 })]);
  });
});

describe("붙여넣기 5종", () => {
  it("① HTS 표(탭)", () => {
    const text = "종목명\t종목코드\t보유수량\t매입가\t현재가\nKODEX 200\t069500\t10\t30,000\t33,000\nTIGER 미국S&P500\t360750\t5\t18,000\t24,750";
    const r = parseTable(textToTable(text));
    expect(r.rows.map((x) => [x.code, x.qty, x.avgPrice])).toEqual([["069500", 10, 30000], ["360750", 5, 18000]]);
  });
  it("② 여러 칸 공백(웹 표를 메모장에 붙인 모양)", () => {
    const text = "종목명      코드      수량     평균단가\nKODEX 미국배당다우존스      489250      200      10,500\n";
    const r = parseTable(textToTable(text));
    expect(r.rows[0]).toMatchObject({ code: "489250", name: "KODEX 미국배당다우존스", qty: 200, avgPrice: 10500 });
  });
  it("③ MTS: A붙은 코드·원/주 글자", () => {
    const text = "종목\t단축코드\t잔고\t평단가\n코덱스200\tA069500\t12주\t31,000원";
    const r = parseTable(textToTable(text));
    expect(r.rows[0]).toMatchObject({ code: "069500", qty: 12, avgPrice: 31000 });
  });
  it("④ 평가금액만 있고 현재가 없음 → 현재가 = 평가금액 ÷ 수량, 손익 괄호 음수", () => {
    const text = "종목명\t보유수량\t매입단가\t평가금액\t평가손익\nTIGER 미국배당다우존스\t100\t12,000\t1,481,500\t(1,000)";
    const r = parseTable(textToTable(text));
    expect(r.rows[0]).toMatchObject({ code: "", qty: 100, curPrice: 14815, value: 1_481_500 });
    const [h] = resolveRows(r.rows, index, "a");
    expect(h.code).toBe("458730"); // 이름으로 코드 채움
  });
  it("⑤ 머리글을 못 찾으면 열 고르기 → 고른 설정으로 읽고, 다음엔 기억한 설정으로", () => {
    const table = textToTable("A\tB\tC\nKODEX 200\t7\t30000\nTIGER 미국S&P500\t2\t18000");
    const first = parseTable(table);
    expect(first.needsColumnPick).toBe(true);
    const picked = parseTable(table, undefined, { headerIndex: 0, columns: { name: 0, qty: 1, avgPrice: 2 } });
    expect(picked.rows.map((x) => x.qty)).toEqual([7, 2]);
    const memory = new Map([[first.signature, { name: 0, qty: 1, avgPrice: 2 }]]);
    const again = parseTable(table, (sig) => memory.get(sig));
    expect(again.needsColumnPick).toBe(false);
    expect(again.rows).toHaveLength(2);
  });
});

describe("미리보기·반영", () => {
  const now = "2026-12-01T00:00:00Z";
  const cur: Holding[] = [
    { id: "a:069500", accountId: "a", code: "069500", name: "KODEX 200", qty: 10, avgPrice: 30000, curPrice: 33000, updatedAt: now },
    { id: "a:360750", accountId: "a", code: "360750", name: "TIGER 미국S&P500", qty: 5, avgPrice: 18000, updatedAt: now },
    { id: "a:458730", accountId: "a", code: "458730", name: "TIGER 미국배당다우존스", qty: 1, avgPrice: 1, updatedAt: now },
  ];
  const incoming: Holding[] = [
    { id: "", accountId: "a", code: "069500", name: "KODEX 200", qty: 10, avgPrice: 30000, updatedAt: now },
    { id: "", accountId: "a", code: "360750", name: "TIGER 미국S&P500", qty: 8, avgPrice: 19000, curPrice: 25000, updatedAt: now },
    { id: "", accountId: "a", code: "489250", name: "KODEX 미국배당다우존스", qty: 3, avgPrice: 10000, updatedAt: now },
  ];
  it("새 종목/바뀐 종목/같은 종목/사라진 종목", () => {
    const d = diffHoldings(cur, incoming);
    expect(countByStatus(d)).toEqual({ new: 1, changed: 1, same: 1, removed: 1 });
  });
  it("이 계좌 전체 바꾸기 vs 바뀐 것만 반영", () => {
    expect(applyHoldings(cur, incoming, "replace").map((h) => h.code).sort()).toEqual(["069500", "360750", "489250"]);
    const only = applyHoldings(cur, incoming, "changedOnly");
    expect(only.map((h) => h.code).sort()).toEqual(["069500", "360750", "458730", "489250"]);
    expect(only.find((h) => h.code === "069500")?.curPrice).toBe(33000); // 엑셀에 현재가가 없으면 기존 값 유지
    expect(only.find((h) => h.code === "360750")).toMatchObject({ qty: 8, curPrice: 25000, id: "a:360750" });
  });
});

describe("자동완성", () => {
  it("코덱스 미국 → KODEX 미국으로 시작, 코덱스 미국 배당 → 더 좁혀짐", () => {
    const wide = searchEtfs(index, "코덱스 미국");
    const narrow = searchEtfs(index, "코덱스 미국 배당");
    expect(wide.every((e) => e.name.startsWith("KODEX 미국"))).toBe(true);
    expect(wide.length).toBeGreaterThan(narrow.length);
    expect(narrow.map((e) => e.code)).toEqual(expect.arrayContaining(["489250", "0046A0", "441640"]));
    expect(narrow.every((e) => e.name.includes("배당"))).toBe(true);
  });
  it("종목코드 6자리 → 그 종목", () => {
    expect(searchEtfs(index, "0008s0")[0].code).toBe("0008S0");
    expect(searchEtfs(index, "458730")[0].name).toBe("TIGER 미국배당다우존스");
  });
  it("초성·붙여 쓴 브랜드·옛 브랜드", () => {
    expect(toChosung("코덱스")).toBe("ㅋㄷㅅ");
    expect(searchEtfs(index, "ㅋㄷㅅ ㅁㄱㅂㄷ").map((e) => e.code)).toContain("489250");
    expect(searchEtfs(index, "타이거미국배당")[0].brand).toBe("TIGER");
    expect(searchEtfs(index, "솔 배당").map((e) => e.code)).toContain("446720");
    expect(searchEtfs(index, "아리랑 고배당").map((e) => e.code)).toEqual(["489030"]); // ARIRANG → PLUS
  });
  it("띄어쓰기 무시, 폐지 종목은 기본 제외", () => {
    expect(searchEtfs(index, "미국배당다우").length).toBeGreaterThan(2);
    expect(searchEtfs(index, "옛종목")).toEqual([]);
    expect(searchEtfs(index, "옛종목", { includeDelisted: true })).toHaveLength(1);
    expect(findByName(index, "코덱스 200")?.code).toBe("069500");
  });
  it("1,200개 넘는 목록에서도 200ms 안", () => {
    const big = buildIndex(BIG);
    const start = performance.now();
    for (const q of ["코덱스 미국 배당", "ㅋㄷㅅ", "채권혼합", "100999", "라이즈 테스트"]) searchEtfs(big, q);
    expect((performance.now() - start) / 5).toBeLessThan(200);
  });
});
