// S2: 저장/불러오기, 자동 백업 최근 5개, 백업 파일 읽기(v7·v6), v6 변환, 입력 정리
import { beforeEach, describe, expect, it } from "vitest";
import { DundeunDB, readAll, writeAll } from "../../src/data/db";
import { autoBackup, AUTO_BACKUP_KEEP, BackupError, backupFileName, makeBackup, parseBackup, summarize } from "../../src/data/backup";
import { addAccount, computeAccountValue, recordSnapshot, saveHolding, setCash, flushChanges, setSampleMode } from "../../src/data/repo";
import { convertV6 } from "../../src/importers/v6Import";
import { mergeSameCode, normalizeCode, parseNumber } from "../../src/importers/normalize";
import { emptyData, type Holding } from "../../src/domain/types";
import { setDatabase } from "../../src/data/db";

let d: DundeunDB;
let n = 0;
beforeEach(async () => {
  d = new DundeunDB(`test-${++n}`);
  setDatabase(d);
  setSampleMode(false);
});

const v6 = {
  version: 6,
  profile: { birth: "1968-05-01", target_monthly: 3_000_000, national_pension_monthly: 1_500_000, monthly_contribution: 500_000 },
  accounts: [
    { id: "dc1", name: "미래에셋 DC", type: "DC", cash: 120_000, sources: { retire_principal: 150_000_000 },
      holdings: [
        { kind: "ETF", code: "8S0", name: "x", qty: 1, avg_price: 1 },
        { kind: "ETF", code: "0008S0", name: "TIGER 미국배당다우존스타겟데일리커버드콜", qty: 100, avg_price: 10000, cur_price: 9840 },
        { kind: "ETF", code: "0008S0", name: "TIGER 미국배당다우존스타겟데일리커버드콜", qty: 50, avg_price: 13001, cur_price: 0 },
        { kind: "ETF", code: 69500, name: "KODEX 200", qty: 10, avg_price: 30000 },
        { kind: "예금", id: "p1", name: "○○ 정기예금", principal: 10_000_000, value: 0, rate: 3.4, maturity_date: "2027-03-02" },
        { kind: "RP", id: "p2", name: "RP 수시", principal: 2_000_000, value: 2_010_000, rate: null },
      ] },
    { id: "x", name: "이상한 계좌", type: "주식", holdings: [] },
  ],
};

describe("입력 정리", () => {
  it("숫자 정리", () => {
    expect(parseNumber("1,234원")).toBe(1234);
    expect(parseNumber("(1,234)")).toBe(-1234);
    expect(parseNumber("▼1,000")).toBe(-1000);
    expect(parseNumber("−12.5%")).toBe(-12.5);
    expect(parseNumber("4,577주")).toBe(4577);
    expect(parseNumber("-")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
  });
  it("종목코드 앞자리 0 보존·정규화", () => {
    expect(normalizeCode(69500)).toBe("069500");
    expect(normalizeCode("A069500")).toBe("069500");
    expect(normalizeCode("69500.0")).toBe("069500");
    expect(normalizeCode("0008s0")).toBe("0008S0");
    expect(normalizeCode("'005930")).toBe("005930");
    expect(normalizeCode("ABCDEF")).toBe("");
  });
  it("같은 종목 합치기(수량 합, 평단 가중평균)", () => {
    const base = { accountId: "a", name: "n", updatedAt: "" };
    const rows: Holding[] = [
      { ...base, id: "1", code: "458730", qty: 100, avgPrice: 10000 },
      { ...base, id: "2", code: "458730", qty: 50, avgPrice: 13001, curPrice: 15000 },
      { ...base, id: "3", code: "069500", qty: 1, avgPrice: 1 },
    ];
    const merged = mergeSameCode(rows);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ qty: 150, avgPrice: Math.round((100 * 10000 + 50 * 13001) / 150), curPrice: 15000 });
  });
});

describe("저장·불러오기", () => {
  it("전체 쓰고 읽기", async () => {
    const data = convertV6(v6).data;
    await writeAll(data, d);
    const back = await readAll(d);
    expect(back.accounts.map((a) => a.name)).toEqual(["미래에셋 DC", "이상한 계좌"]);
    expect(back.holdings).toHaveLength(data.holdings.length);
    expect(back.profile.birthYear).toBe(1968);
  });

  it("종목 저장 → 이 달 평가액 기록", async () => {
    const acc = await addAccount("내 IRP", "IRP", d);
    await saveHolding({ accountId: acc.id, code: "458730", name: "TIGER 미국배당다우존스", qty: 10, avgPrice: 10000, curPrice: 12000 }, d);
    await setCash(acc.id, 5000, d);
    const snap = await recordSnapshot(acc.id, d);
    expect(snap.value).toBe(10 * 12000 + 5000);
    expect(computeAccountValue([], [], 7)).toBe(7);
  });
});

describe("자동 백업", () => {
  it("최근 5개만 남긴다", async () => {
    await addAccount("a", "일반", d);
    for (let i = 0; i < 7; i++) await autoBackup(`변경 ${i}`, d, new Date(2026, 11, 1, 10, i));
    const rows = await d.autoBackups.orderBy("createdAt").toArray();
    expect(rows).toHaveLength(AUTO_BACKUP_KEEP);
    expect(rows[0].reason).toBe("변경 2");
    expect(parseBackup(rows[4].json).data.accounts[0].name).toBe("a");
  });
  it("샘플 모드에서는 자동 백업하지 않는다", async () => {
    setSampleMode(true);
    await flushChanges();
    expect(await d.autoBackups.count()).toBe(0);
  });
});

describe("백업 파일", () => {
  it("v7 백업 만들기·읽기·미리보기 요약", () => {
    const data = convertV6(v6).data;
    const text = JSON.stringify(makeBackup(data, new Date("2026-12-01T00:00:00Z")));
    const back = parseBackup(text);
    expect(back.source).toBe("v7");
    expect(back.exportedAt).toBe("2026-12-01T00:00:00.000Z");
    expect(summarize(back.data)).toMatchObject({ accounts: 2, otherAssets: 2 });
  });
  it("v6 데이터 파일도 바로 읽는다", () => {
    expect(parseBackup(JSON.stringify(v6)).source).toBe("v6");
  });
  it("잘못된 파일은 이유를 알려 준다", () => {
    expect(() => parseBackup("not json")).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify({ hello: 1 }))).toThrow("든든연금 백업 파일이 아니에요.");
    expect(() => parseBackup(JSON.stringify({ app: "dundeun-v7", format: 99, data: emptyData() }))).toThrow("더 새 버전");
  });
  it("파일 이름", () => {
    expect(backupFileName(new Date(2026, 11, 1, 9, 5))).toBe("든든연금_백업_20261201_0905.json");
  });
});

describe("v6 가져오기 변환", () => {
  const { data, notes } = convertV6(v6);
  it("계좌·예수금·종목·기타 상품", () => {
    expect(data.accounts[0]).toMatchObject({ id: "dc1", type: "DC" });
    expect(data.accounts[1].type).toBe("일반");
    expect(data.cash).toEqual([expect.objectContaining({ accountId: "dc1", amount: 120_000 })]);
    const codes = data.holdings.map((h) => h.code).sort();
    expect(codes).toEqual(["", "0008S0", "069500"]); // "8S0"은 올바른 코드가 아니라 이름만 가져온다
    const cc = data.holdings.find((h) => h.code === "0008S0")!;
    expect(cc.qty).toBe(150);
    expect(cc.avgPrice).toBe(Math.round((100 * 10000 + 50 * 13001) / 150));
    expect(data.holdings.find((h) => h.code === "069500")?.qty).toBe(10);
    expect(data.otherAssets.map((o) => [o.kind, o.amount])).toEqual([["예금", 10_000_000], ["예금", 2_010_000]]);
  });
  it("프로필·DC 퇴직금 원금", () => {
    expect(data.profile).toMatchObject({ birthYear: 1968, nationalPensionMonthly: 1_500_000, monthlyContribution: 500_000, dcRetirePrincipal: 150_000_000, targetMonthly: 5_000_000 });
  });
  it("안내 문구", () => {
    expect(notes.some((m) => m.includes("'일반'"))).toBe(true);
    expect(notes.some((m) => m.includes("하나로 합쳤어요"))).toBe(true);
    expect(notes.some((m) => m.includes("RP"))).toBe(true);
    expect(notes.some((m) => m.includes("500만 원"))).toBe(true);
    expect(notes.some((m) => m.includes("종목코드가 없어"))).toBe(true);
  });
});
