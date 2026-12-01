// S5: 계산 엔진 — v6 골든 비교, 세금·한도·건강보험, 예상 세후 월 수령액, 원금 지킴이, 할 일, 포트폴리오, 연금 받는 계획
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as tax from "../../src/domain/tax";
import { afterTaxIncome, monthsUntil, projectAccounts, PROJECTION_CAP } from "../../src/domain/income";
import { positions, riskRatio, summarize, toEtfMap, wonLabel } from "../../src/domain/holdingsView";
import { principalGuard } from "../../src/domain/guard";
import { buildTodos, nextWithdrawalDate } from "../../src/domain/todos";
import { allMixes, bestMix, currentMix, mixChanges, mixStats, rangeLabel, replacementCandidates, splitPlan, suggest } from "../../src/domain/portfolio";
import { payoutPlan, withdrawalOrder } from "../../src/domain/withdrawal";
import { emptyData, type AppData, type Snapshot } from "../../src/domain/types";
import type { EtfInfo } from "../../src/domain/etf";
import { TYPE_STATS } from "../../src/config/assumptions";
import { REAL } from "./fixtures/etfs";

describe("이전 파이썬판(v6)과 같은 결과(골든 20개, 1원 단위)", () => {
  const golden = JSON.parse(readFileSync("tests/unit/fixtures/golden_v6.json", "utf8")).cases as { fn: string; args: number[]; v6: number | null; method?: string; keeps?: boolean }[];
  it("20개", () => expect(golden).toHaveLength(20));
  for (const c of golden) {
    it(`${c.fn}(${c.args.join(", ")})`, () => {
      let mine: number | null;
      switch (c.fn) {
        case "pensionTaxRate": mine = tax.pensionTaxRate(c.args[0]); break;
        case "retireTaxPayRatio": mine = tax.retireTaxPayRatio(c.args[0]); break;
        case "incomeTax": mine = tax.incomeTax(c.args[0]); break;
        case "pensionIncomeDeduction": mine = tax.pensionIncomeDeduction(c.args[0]); break;
        case "privatePensionTax": {
          const r = tax.privatePensionTax(c.args[0], c.args[1], c.args[2]);
          expect(r.method).toBe(c.method);
          mine = r.tax; break;
        }
        case "withdrawalLimit": mine = tax.withdrawalLimit(c.args[0], c.args[1]); break;
        case "judgeHealth": {
          const r = tax.judgeHealth(c.args[0], c.args[1], c.args[2], c.args[3]);
          expect(r.keeps).toBe(c.keeps);
          mine = r.premiumAnnual; break;
        }
        default: throw new Error(c.fn);
      }
      if (c.v6 === null) expect(mine).toBeNull();
      else if (c.v6 < 1) expect(mine).toBeCloseTo(c.v6, 10);   // 비율
      else expect(Math.round(mine!)).toBe(Math.round(c.v6));   // 금액: 1원 단위
    });
  }
});

describe("세금 경계", () => {
  it("1,500만 원 정확히는 저율, 1원 넘으면 전액 비교", () => {
    expect(tax.privatePensionTax(15_000_000, 62).method).toBe("저율");
    const over = tax.privatePensionTax(15_000_001, 62);
    expect(over.overThreshold).toBe(true);
    expect(over.tax).toBeCloseTo(Math.min(over.separate!, over.comprehensive!), 6);
  });
  it("퇴직소득세 내는 비율: 10년차 70%, 11년차 60%, 21년차 50%", () => {
    expect([10, 11, 20, 21].map(tax.retireTaxPayRatio)).toEqual([0.7, 0.6, 0.6, 0.5]);
  });
  it("연금 수령 한도: 1년차 평가액÷10×120%, 11년차부터 없음", () => {
    expect(tax.withdrawalLimit(100_000_000, 1)).toBeCloseTo(12_000_000, 6);
    expect(tax.withdrawalLimit(100_000_000, 11)).toBeNull();
  });
  it("건강보험: 기록 없으면 판정 안 함, 금융소득 1,000만 원 이하는 반영 안 함, 사적연금 미반영", () => {
    expect(tax.judgeHealth(0, 0, 0, 0).judged).toBe(false);
    expect(tax.judgeHealth(0, 10_000_000, 0, 0).financialCounted).toBe(0);
    expect(tax.judgeHealth(0, 10_000_001, 0, 0).financialCounted).toBe(10_000_001);
    expect(tax.judgeHealth(5_000_000, 0, 0, 50_000_000).keeps).toBe(true);
  });
  it("일반계좌 15.4%, ISA 200만 넘는 부분 9.9%", () => {
    expect(tax.dividendTax(1_000_000)).toBeCloseTo(154_000, 6);
    expect(tax.isaTax(3_000_000)).toBeCloseTo(99_000, 6);
  });
});

// ── 예상 세후 월 수령액 ─────────────────────────────────────────────
const etfs: EtfInfo[] = REAL.map((e) => ({ ...e, price: 10_000, yieldPct: e.category === "cc" ? 12 : e.category === "divgrowth" ? 3.5 : 1, ret1y: e.category === "cc" ? 5 : 10 }));
const etfMap = toEtfMap(etfs);
function sample(): AppData {
  const d = emptyData();
  const now = "2026-12-01T00:00:00Z";
  d.accounts = [
    { id: "dc", name: "미래에셋 DC", type: "DC", order: 0, createdAt: now },
    { id: "ps", name: "연금저축", type: "연금저축", order: 1, createdAt: now },
    { id: "gen", name: "일반", type: "일반", order: 2, createdAt: now },
  ];
  d.holdings = [
    { id: "dc:0008S0", accountId: "dc", code: "0008S0", name: "", qty: 10_000, avgPrice: 9000, updatedAt: now },  // cc 1억
    { id: "dc:458730", accountId: "dc", code: "458730", name: "", qty: 10_000, avgPrice: 9000, updatedAt: now },  // 배당 1억
    { id: "ps:489250", accountId: "ps", code: "489250", name: "", qty: 10_000, avgPrice: 9000, updatedAt: now },  // 배당 1억
    { id: "gen:360750", accountId: "gen", code: "360750", name: "", qty: 5_000, avgPrice: 9000, updatedAt: now }, // 성장 5천만
  ];
  d.cash = [{ accountId: "dc", amount: 10_000_000, updatedAt: now }];
  d.profile = { ...d.profile, birthYear: 1968, nationalPensionMonthly: 1_500_000, monthlyContribution: 0, dcRetirePrincipal: 50_000_000 };
  return d;
}

describe("예상 세후 월 수령액", () => {
  const data = sample();
  const pos = positions(data, etfMap);
  it("요약 한 줄 재료: 총액·유형·월 분배금·원금 감소", () => {
    const s = summarize(pos);
    expect(s.total).toBe(360_000_000);
    expect(s.byType.cc).toBe(100_000_000);
    expect(s.monthlyDist).toBeCloseTo((100e6 * 0.12 + 200e6 * 0.035 + 50e6 * 0.01) / 12, 3);
    expect(s.erodingCount).toBe(1); // 커버드콜: 실제 수익 5% < 분배율 12% − 3%p
    expect(wonLabel(466_586_014)).toBe("4억 6,658만 원");
  });
  it("DC 위험자산 비중", () => {
    expect(riskRatio(data.accounts[0], pos)).toBeCloseTo(200 / 210, 6);
  });
  it("퇴직 연월까지 키우기(유형별 계획 수익 상한 7%)", () => {
    const now = new Date(2026, 11, 1);
    expect(monthsUntil(now, "2030-12")).toBe(48);
    const pr = projectAccounts(data, pos, now);
    const dc = pr.find((p) => p.account.id === "dc")!;
    const capped = Math.min(TYPE_STATS.cc.expected, PROJECTION_CAP);
    expect(dc.valueAtRetire).toBeGreaterThan(210_000_000);
    expect(dc.valueAtRetire).toBeLessThan(210_000_000 * Math.pow(1 + Math.max(capped, PROJECTION_CAP), 4) + 1);
  });
  it("국민연금 전/후, 목표 대비", () => {
    const pr = projectAccounts(data, pos, new Date(2026, 11, 1));
    const before = afterTaxIncome(data, pr, "before");
    const after = afterTaxIncome(data, pr, "after");
    expect(before.age).toBe(2031 - 1968);
    expect(before.nationalPension.grossMonthly).toBe(0);
    expect(after.nationalPension.grossMonthly).toBe(1_500_000);
    expect(after.netMonthly).toBeGreaterThan(before.netMonthly);
    expect(before.netMonthly).toBeLessThan(before.grossMonthly);
    expect(before.targetPct).toBeCloseTo((before.netMonthly / 5_000_000) * 100, 6);
    expect(before.gapMonthly).toBeCloseTo(before.netMonthly - 5_000_000, 6);
  });
});

describe("원금 지킴이", () => {
  const snap = (accountId: string, month: string, value: number, inflow = 0): Snapshot => ({ id: `${accountId}:${month}`, accountId, month, value, inflow, recordedAt: "" });
  it("기록 2달 미만이면 판단 안 함", () => {
    expect(principalGuard([snap("a", "2026-11", 100)]).changePct).toBeNull();
  });
  it("입금은 빼고 원금 증감을 본다", () => {
    const g = principalGuard([snap("a", "2026-06", 100_000_000), snap("a", "2026-09", 105_000_000, 10_000_000), snap("a", "2026-12", 97_900_000)]);
    expect(g.changePct).toBeCloseTo(-12.1, 6);
    expect(g.eroding).toBe(true);
  });
  it("계좌 기록이 비는 달은 직전 값", () => {
    const g = principalGuard([snap("a", "2026-10", 100), snap("b", "2026-10", 100), snap("a", "2026-11", 110)]);
    expect(g.series.map((p) => p.value)).toEqual([200, 210]);
  });
});

describe("이번 달 할 일", () => {
  it("인출 2주 전·한도 초과·원금 감소, 최대 3줄, 경고 먼저", () => {
    const data = sample();
    data.withdrawals = [{ id: "w", accountId: "dc", repeat: "yearly", month: 12, day: 10, amount: 5_000_000, startYear: null, note: "" }];
    const pos = positions(data, etfMap);
    const todos = buildTodos(data, pos, new Date(2026, 11, 1), new Date(2026, 9, 1));
    expect(todos).toHaveLength(3);
    expect(todos.map((t) => t.id)).toEqual(["risk:dc", "erode", "wd:w"]);
    expect(todos[2].text).toContain("12월 10일");
    expect(todos[2].text).toContain("준비됨");
  });
  it("다음 인출일(올해 지났으면 내년)", () => {
    const w = { id: "", accountId: "", repeat: "yearly" as const, month: 1, day: 5, amount: 1, startYear: null, note: "" };
    expect(nextWithdrawalDate(w, new Date(2026, 11, 1)).getFullYear()).toBe(2027);
  });
});

describe("포트폴리오 제안", () => {
  it("5% 단위 조합 10,626가지", () => expect(allMixes()).toHaveLength(10626));
  it("견딜 손실·퇴직연금 70%·커버드콜 원금 조건을 지킨다", () => {
    const input = { total: 500_000_000, retireShare: 0.6, lossTolerance: 80_000_000 };
    for (const f of [0.6, 1, 1.5]) {
      const r = bestMix(input, f)!;
      expect(Math.abs(r.stats.mdd) * input.total).toBeLessThanOrEqual(80_000_000 * f + 1);
      expect(r.mix.bond).toBeGreaterThanOrEqual(0.3 * 0.6 - 1e-9);
      expect(r.stats.yield).toBeLessThanOrEqual(r.stats.plannedReturn + 1e-9);
    }
  });
  it("3가지 카드: 공격형이 가장 수익이 높고, 한도 초과 표시, 가장 맞음 하나", () => {
    const input = { total: 500_000_000, retireShare: 0.6, lossTolerance: 80_000_000 };
    const cards = suggest(input, (_m, s) => (500_000_000 * s.yield * 0.9) / 12, 5_000_000);
    expect(cards.map((c) => c.label)).toEqual(["안정형", "중간형", "조금 공격형"]);
    expect(cards[2].stats!.plannedReturn).toBeGreaterThanOrEqual(cards[0].stats!.plannedReturn);
    expect(cards[0].overLimit).toBe(false);
    expect(cards.filter((c) => c.bestFit)).toHaveLength(1);
    expect(cards.find((c) => c.bestFit)!.overLimit).toBe(false);
  });
  it("견딜 손실이 아주 작으면 조건에 맞는 조합이 없을 수 있다", () => {
    expect(bestMix({ total: 1e9, retireShare: 0, lossTolerance: 1 }, 0.6)).toBeNull();
  });
  it("지금 비중과 차이(줄일 것/늘릴 것)", () => {
    const pos = positions(sample(), etfMap);
    const now = currentMix(pos);
    expect(Object.values(now).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    const ch = mixChanges(now, { bond: 0.3, divgrowth: 0.4, growth: 0.2, reit: 0, cc: 0.1 }, 360_000_000);
    expect(ch[0].amount).toBeLessThan(0);
    expect(ch.at(-1)!.amount).toBeGreaterThan(0);
    expect(mixStats({ bond: 1, divgrowth: 0, growth: 0, reit: 0, cc: 0 }).mdd).toBeCloseTo(TYPE_STATS.bond.mdd, 9);
  });
  it("교체 후보: 같은 유형, 연금계좌 레버리지 제외, 원금 감소 제외, 최대 3개", () => {
    const list: EtfInfo[] = [
      ...etfs.map((e) => ({ ...e, aum: 1000 })),
      { ...etfs[0], code: "LEV001", name: "KODEX 미국배당 레버리지", category: "divgrowth", aum: 1000, ret3y: 99 },
    ];
    const c = replacementCandidates(list, "divgrowth", "IRP", false, ["458730"]);
    expect(c.length).toBeLessThanOrEqual(3);
    expect(c.every((e) => e.category === "divgrowth" && e.code !== "458730" && !e.name.includes("레버리지"))).toBe(true);
    expect(replacementCandidates(list, "cc", "DC", true).every((e) => e.safe)).toBe(true);
  });
  it("나눠 사기: 큰 금액 6개월, 작은 금액 3개월, 합계 그대로", () => {
    const big = splitPlan(60_000_000, 300_000_000, new Date(2026, 11, 1));
    expect(big).toHaveLength(6);
    expect(big.reduce((s, x) => s + x.amount, 0)).toBe(60_000_000);
    expect(big[0].month).toBe("2026-12");
    expect(splitPlan(10_000_000, 300_000_000, new Date(2026, 11, 1))).toHaveLength(3);
  });
  it("1년 범위 위치 설명은 단정하지 않는다", () => {
    expect(rangeLabel(95)).toContain("나눠 사는 방법도");
    expect(rangeLabel(10)).toContain("하위");
    expect(`${rangeLabel(95)}${rangeLabel(10)}${rangeLabel(50)}`).not.toMatch(/사세요|파세요|추천|매수|매도/);
  });
});

describe("연금 받는 계획", () => {
  const data = sample();
  const pr = projectAccounts(data, positions(data, etfMap), new Date(2026, 11, 1));
  const plan = payoutPlan(data, pr);
  it("2031년부터 국민연금 시작 2년 뒤까지, 국민연금은 2035년 11월부터 2달", () => {
    expect(plan[0].year).toBe(2031);
    expect(plan.at(-1)!.year).toBe(2037);
    expect(plan.find((y) => y.year === 2035)!.nationalPension).toBe(1_500_000 * 2);
    expect(plan.find((y) => y.year === 2036)!.nationalPension).toBe(1_500_000 * 12);
  });
  it("연금계좌에는 연금 수령 한도, 일반계좌는 없음", () => {
    const y1 = plan[0];
    expect(y1.cells.find((c) => c.accountId === "dc")!.limit).not.toBeNull();
    expect(y1.cells.find((c) => c.accountId === "gen")!.limit).toBeNull();
  });
  it("인출 순서 안내에 단정 표현 없음", () => {
    const text = withdrawalOrder(data).join(" ");
    expect(text).toContain("70%");
    expect(text).not.toMatch(/사세요|파세요|추천|매수|매도/);
  });
});
