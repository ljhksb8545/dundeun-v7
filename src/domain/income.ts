// 예상 세후 월 수령액(순수 함수): 퇴직 때까지 자산이 자란다고 보고, 원금은 두고 분배금만 받을 때 세금 뒤 매달 얼마인지.
// 계산: 지금 자산(유형별) → 퇴직 연월까지 유형별 예상 실제 수익으로 키움(+매달 적립) → 유형별 분배율 → 계좌별 세금 → 세후 월액.
// 국민연금 시작 전/후를 나눈다. 모든 결과는 과거 자료 기준 참고 정보다.
import { TYPE_STATS } from "../config/assumptions";
import { PENSION_TYPES, type Account, type AppData, type AssetType } from "./types";
import type { Position } from "./holdingsView";
import { BASIC_DEDUCTION } from "../config/taxRules";
import { dividendTax, isaTax, pensionIncomeDeduction, pensionTaxRate, privatePensionTax, publicPensionTax } from "./tax";

/** 계획에 쓰는 연 실제 수익 상한: 과거 수익이 높았던 유형도 계획은 연 7%까지만(목표 실제 수익 6~7% 기준, 보수적으로) */
export const PROJECTION_CAP = 0.07;

export function monthsUntil(from: Date, ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return Math.max(0, (y - from.getFullYear()) * 12 + (m - (from.getMonth() + 1)));
}

/** 유형의 계획용 연 수익(상한 적용) */
export function plannedReturn(type: AssetType): number {
  return type === "cash" ? 0 : Math.min(TYPE_STATS[type].expected, PROJECTION_CAP);
}

export interface AccountProjection {
  account: Account;
  valueNow: number;
  valueAtRetire: number;
  annualDist: number;       // 퇴직 뒤 연 분배금(세전)
  yield: number;            // 계좌 평균 분배율
  returnRate: number;       // 계좌 평균 계획 수익(연, 분배금 포함)
}

/** 퇴직 연월의 계좌별 예상 평가액과 연 분배금. 매달 적립금은 연금계좌에 지금 비중대로 나눠 넣는다고 본다. */
export function projectAccounts(data: AppData, pos: Position[], now: Date): AccountProjection[] {
  const months = monthsUntil(now, data.profile.retireYm);
  const pensionTotal = data.accounts.filter((a) => PENSION_TYPES.includes(a.type))
    .reduce((s, a) => s + pos.filter((p) => p.accountId === a.id).reduce((x, p) => x + p.value, 0), 0);
  return data.accounts.map((account) => {
    const mine = pos.filter((p) => p.accountId === account.id);
    const valueNow = mine.reduce((s, p) => s + p.value, 0);
    let valueAtRetire = 0;
    let annualDist = 0;
    for (const p of mine) {
      const grown = p.value * Math.pow(1 + plannedReturn(p.type), months / 12);
      valueAtRetire += grown;
      annualDist += grown * p.yield;
    }
    // 매달 적립(연금계좌 비중대로), 적립분은 계좌 평균 수익·분배율을 따른다
    const share = PENSION_TYPES.includes(account.type) && pensionTotal > 0 ? valueNow / pensionTotal : 0;
    const contribution = data.profile.monthlyContribution * share;
    const avgReturn = valueNow ? mine.reduce((s, p) => s + p.value * plannedReturn(p.type), 0) / valueNow : 0;
    const avgYield = valueNow ? mine.reduce((s, p) => s + p.value * p.yield, 0) / valueNow : 0;
    if (contribution > 0 && months > 0) {
      const r = avgReturn / 12;
      const fv = r ? contribution * ((Math.pow(1 + r, months) - 1) / r) : contribution * months;
      valueAtRetire += fv;
      annualDist += fv * avgYield;
    }
    return { account, valueNow, valueAtRetire, annualDist, yield: valueAtRetire ? annualDist / valueAtRetire : avgYield, returnRate: avgReturn };
  });
}

export interface IncomeResult {
  phase: "before" | "after";     // 국민연금 시작 전/후
  age: number | null;
  grossMonthly: number;          // 세전 월(분배금 + 국민연금)
  netMonthly: number;            // 세후 월
  taxMonthly: number;
  targetPct: number;             // 목표 대비 %
  gapMonthly: number;            // +여유 / −부족
  privatePension: { annual: number; method: string; overThreshold: boolean };
  byAccount: { account: Account; grossAnnual: number; taxAnnual: number }[];
  nationalPension: { grossMonthly: number; taxMonthly: number };
}

/**
 * 세후 월 수령액. phase "before" = 퇴직 직후(2031년, 국민연금 전), "after" = 국민연금 시작 뒤.
 * 연금계좌: DC 안 퇴직금 원금 부분은 퇴직소득세 몫(1,500만 원 기준에 안 들어감). 퇴직소득세 금액을 모르므로
 * 그 부분에도 연금소득세율을 보수적으로 적용한다(실제는 대개 더 낮음). 나머지는 사적연금 과세(1,500만 원 기준).
 */
export function afterTaxIncome(data: AppData, projections: AccountProjection[], phase: "before" | "after"): IncomeResult {
  const p = data.profile;
  const retireYear = Number(p.retireYm.slice(0, 4));
  const npYear = Number(p.nationalPensionStartYm.slice(0, 4));
  const year = phase === "before" ? retireYear + 1 : Math.max(npYear + 1, retireYear + 1);
  const age = p.birthYear ? year - p.birthYear : null;
  const taxAge = age ?? 60;
  const npAnnual = phase === "after" ? p.nationalPensionMonthly * 12 : 0;
  const npTax = npAnnual ? publicPensionTax(npAnnual) : 0;

  const byAccount: IncomeResult["byAccount"] = [];
  let privateTaxable = 0;
  let retireRegion = 0;
  for (const pr of projections) {
    const a = pr.account;
    if (a.type === "일반") byAccount.push({ account: a, grossAnnual: pr.annualDist, taxAnnual: dividendTax(pr.annualDist) });
    else if (a.type === "ISA") byAccount.push({ account: a, grossAnnual: pr.annualDist, taxAnnual: isaTax(pr.annualDist) });
    else {
      // 연금계좌: DC 퇴직금 원금 비율만큼은 퇴직 재원
      const retireShare = a.type === "DC" && p.dcRetirePrincipal ? Math.min(1, p.dcRetirePrincipal / Math.max(pr.valueAtRetire, 1)) : 0;
      retireRegion += pr.annualDist * retireShare;
      privateTaxable += pr.annualDist * (1 - retireShare);
      byAccount.push({ account: a, grossAnnual: pr.annualDist, taxAnnual: 0 }); // 아래에서 나눠 넣음
    }
  }
  // 종합과세 비교 때 국민연금 과세표준을 '다른 소득'으로 본다
  const npBase = npAnnual ? Math.max(npAnnual - pensionIncomeDeduction(npAnnual) - BASIC_DEDUCTION, 0) : 0;
  const ppt = privatePensionTax(privateTaxable, taxAge, npBase);
  const retireTax = retireRegion * pensionTaxRate(taxAge);
  const pensionTaxTotal = ppt.tax + retireTax;
  const pensionGross = privateTaxable + retireRegion;
  for (const row of byAccount) {
    if (PENSION_TYPES.includes(row.account.type)) row.taxAnnual = pensionGross ? (pensionTaxTotal * row.grossAnnual) / pensionGross : 0;
  }
  const grossAnnual = byAccount.reduce((s, r) => s + r.grossAnnual, 0) + npAnnual;
  const taxAnnual = byAccount.reduce((s, r) => s + r.taxAnnual, 0) + npTax;
  const netMonthly = (grossAnnual - taxAnnual) / 12;
  return {
    phase, age,
    grossMonthly: grossAnnual / 12, netMonthly, taxMonthly: taxAnnual / 12,
    targetPct: p.targetMonthly ? (netMonthly / p.targetMonthly) * 100 : 0,
    gapMonthly: netMonthly - p.targetMonthly,
    privatePension: { annual: privateTaxable, method: ppt.method, overThreshold: ppt.overThreshold },
    byAccount,
    nationalPension: { grossMonthly: npAnnual / 12, taxMonthly: npTax / 12 },
  };
}
