// 세금 계산(순수 함수). 숫자는 config/taxRules.ts에서만 읽는다. 이전 파이썬판(v6 core)과 결과가 같아야 한다(골든 시험).
import {
  BASIC_DEDUCTION, DIVIDEND_TAX_RATE, HEALTH, INCOME_TAX_BRACKETS, ISA_EXCESS_TAX_RATE, ISA_TAX_FREE, LOCAL_TAX_RATIO,
  PENSION_INCOME_DEDUCTION, PENSION_INCOME_DEDUCTION_CAP, PENSION_TAX_RATES, PRIVATE_PENSION_THRESHOLD, RETIRE_TAX_PAY_RATIO,
  SEPARATE_TAX_RATE, WITHDRAWAL_LIMIT,
} from "../config/taxRules";

const EPS = 1e-6;

/** 연금소득세율(소수, 지방세 포함). 나이는 그 해 만 나이. */
export function pensionTaxRate(age: number): number {
  const row = PENSION_TAX_RATES.find((r) => r.minAge <= age && age <= r.maxAge);
  return (row ?? PENSION_TAX_RATES[PENSION_TAX_RATES.length - 1]).rate;
}

/** 퇴직금 재원을 연금으로 받을 때 퇴직소득세 중 내는 비율(실제 수령 연차 기준) */
export function retireTaxPayRatio(yearNo: number): number {
  return (RETIRE_TAX_PAY_RATIO.find((r) => yearNo <= r.maxYear) ?? RETIRE_TAX_PAY_RATIO[RETIRE_TAX_PAY_RATIO.length - 1]).ratio;
}

/** 종합소득세(과세표준 기준, 기본은 지방소득세 포함) */
export function incomeTax(base: number, includeLocal = true): number {
  const b = Math.max(base, 0);
  let lower = 0;
  let tax = 0;
  for (const row of INCOME_TAX_BRACKETS) {
    const span = Math.min(b, row.upto) - lower;
    tax += Math.max(span, 0) * row.rate;
    if (b <= row.upto) break;
    lower = row.upto;
  }
  return includeLocal ? tax * (1 + LOCAL_TAX_RATIO) : tax;
}

/** 연금소득공제(한도 900만 원) */
export function pensionIncomeDeduction(amount: number): number {
  let lower = 0;
  let deduction = 0;
  for (const row of PENSION_INCOME_DEDUCTION) {
    if (amount <= row.upto) {
      deduction = row.base + (amount - lower) * row.rate;
      break;
    }
    lower = row.upto;
  }
  return Math.min(Math.max(deduction, 0), PENSION_INCOME_DEDUCTION_CAP);
}

export interface PrivatePensionTax {
  tax: number;
  method: "저율" | "분리과세" | "종합과세";
  separate: number | null;
  comprehensive: number | null;
  overThreshold: boolean;
}

/**
 * 사적연금(과세 재원) 한 해 합계의 세금. 1,500만 원 이하면 나이별 저율,
 * 넘으면 전액에 대해 16.5% 분리과세와 종합과세(다른 종합소득 과세표준 위에 더해지는 몫) 중 작은 쪽.
 */
export function privatePensionTax(total: number, age: number, otherBase = 0): PrivatePensionTax {
  const low = total * pensionTaxRate(age);
  if (total <= PRIVATE_PENSION_THRESHOLD + EPS) return { tax: low, method: "저율", separate: null, comprehensive: null, overThreshold: false };
  const separate = total * SEPARATE_TAX_RATE;
  const base = Math.max(otherBase, 0);
  const taxable = Math.max(total - pensionIncomeDeduction(total), 0);
  const comprehensive = incomeTax(base + taxable) - incomeTax(base);
  return {
    tax: Math.min(separate, comprehensive), method: separate <= comprehensive ? "분리과세" : "종합과세",
    separate, comprehensive, overThreshold: true,
  };
}

/** 연금 수령 한도 = 평가액 ÷ (11 − 수령연차) × 120%. 11년차부터 한도 없음(null). */
export function withdrawalLimit(balance: number, yearNo: number): number | null {
  if (yearNo >= WITHDRAWAL_LIMIT.freeFromYear) return null;
  return (balance / (WITHDRAWAL_LIMIT.freeFromYear - yearNo)) * WITHDRAWAL_LIMIT.multiplier;
}

/** 국민연금(공적연금) 한 해 세금 대략치: 연금소득공제·본인 기본공제 뒤 종합소득세(지방세 포함). 다른 소득이 없다고 본다. */
export function publicPensionTax(annual: number): number {
  const base = Math.max(annual - pensionIncomeDeduction(annual) - BASIC_DEDUCTION, 0);
  return incomeTax(base);
}

/** 일반계좌 분배금 세금(15.4%) */
export function dividendTax(amount: number): number {
  return Math.max(amount, 0) * DIVIDEND_TAX_RATE;
}

/** ISA 안 분배금: 비과세 한도를 넘는 부분만 9.9%(만기 때 한꺼번에 내는 것을 해마다 나눠 본 대략치) */
export function isaTax(annualGain: number, lowIncome = false): number {
  const free = lowIncome ? ISA_TAX_FREE.lowIncome : ISA_TAX_FREE.general;
  return Math.max(annualGain - free, 0) * ISA_EXCESS_TAX_RATE;
}

export interface HealthJudge {
  judged: boolean;
  keeps: boolean | null;          // 피부양자 유지 가능
  dependentIncome: number;        // 피부양자 판정 소득
  financialCounted: number;       // 반영된 금융소득(1,000만 원 이하면 0)
  premiumAnnual: number | null;   // 탈락하면 지역가입자 소득분 보험료(재산분 빼고, 대략)
  privateIncluded: boolean;
}

/**
 * 건강보험 피부양자 판정(단순 추정, 재산·가족 요건 미반영).
 * publicPension: 국민연금 연액, financial: 일반계좌 분배금+예금 이자+그 밖 금융소득, other: 근로·사업·임대 소득, privatePension: 사적연금 연액.
 */
export function judgeHealth(publicPension: number, financial: number, other: number, privatePension: number): HealthJudge {
  if (publicPension <= 0 && financial <= 0 && other <= 0 && privatePension <= 0) {
    return { judged: false, keeps: null, dependentIncome: 0, financialCounted: 0, premiumAnnual: null, privateIncluded: HEALTH.privatePensionIncluded };
  }
  const financialCounted = financial > HEALTH.financialIncomeFloor ? financial : 0;
  const privateCounted = HEALTH.privatePensionIncluded ? privatePension : 0;
  const dependentIncome = publicPension * HEALTH.publicPensionRatioDependent + other + financialCounted + privateCounted;
  const keeps = dependentIncome <= HEALTH.dependentIncomeLimit;
  const regional = publicPension * HEALTH.publicPensionRatioRegional + other + financialCounted + privateCounted;
  return { judged: true, keeps, dependentIncome, financialCounted, premiumAnnual: keeps ? null : regional * HEALTH.premiumRate, privateIncluded: HEALTH.privatePensionIncluded };
}
