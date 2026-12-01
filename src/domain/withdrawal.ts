// 연금 받는 계획(순수 함수): 연도별 × 계좌별 수령액·세금·연금 수령 한도, 세금이 적은 인출 순서, 건강보험 확인.
// 원금은 두고 분배금만 받는다고 본다(정기 인출이 있으면 그 금액). 모든 세율·한도는 config/taxRules.ts.
import { PRIVATE_PENSION_THRESHOLD } from "../config/taxRules";
import type { AccountProjection } from "./income";
import { dividendTax, isaTax, judgeHealth, pensionTaxRate, privatePensionTax, publicPensionTax, retireTaxPayRatio, withdrawalLimit, type HealthJudge } from "./tax";
import { PENSION_TYPES, type AppData } from "./types";

export interface PlanCell {
  accountId: string;
  amount: number;          // 그 해 받는 금액(세전)
  tax: number;
  limit: number | null;    // 연금 수령 한도(연금계좌, 11년차부터 없음)
  overLimit: boolean;
}
export interface PlanYear {
  year: number;
  age: number | null;
  cells: PlanCell[];
  nationalPension: number;  // 그 해 국민연금(세전)
  privateTaxable: number;   // 1,500만 원 기준에 들어가는 사적연금
  method: string;           // 저율 / 분리과세 / 종합과세
  totalGross: number;
  totalTax: number;
  netMonthly: number;
  health: HealthJudge;
}

const firstPayoutYear = (data: AppData) => Number(data.profile.retireYm.slice(0, 4)) + 1;

/** 그 해 국민연금(시작한 해는 시작 달부터) */
function npForYear(data: AppData, year: number): number {
  const [y, m] = data.profile.nationalPensionStartYm.split("-").map(Number);
  if (year < y) return 0;
  const months = year === y ? 12 - m + 1 : 12;
  return data.profile.nationalPensionMonthly * months;
}

export function payoutPlan(data: AppData, projections: AccountProjection[], yearsAfterNp = 2): PlanYear[] {
  const p = data.profile;
  const start = firstPayoutYear(data);
  const npYear = Number(p.nationalPensionStartYm.slice(0, 4));
  const end = Math.max(npYear + yearsAfterNp, start + 4);
  const out: PlanYear[] = [];
  // 계좌 잔액은 해마다 (계획 수익 − 분배율)만큼 자란다(분배금은 받아 쓰므로)
  const balance = new Map(projections.map((pr) => [pr.account.id, pr.valueAtRetire]));
  for (let year = start; year <= end; year++) {
    const age = p.birthYear ? year - p.birthYear : null;
    const taxAge = age ?? 60;
    const yearNo = year - start + 1; // 연금 수령 연차(퇴직 다음 해부터 1년차로 본다)
    const cells: PlanCell[] = [];
    let privateTaxable = 0, retireRegion = 0, otherTax = 0, financial = 0;
    for (const pr of projections) {
      const a = pr.account;
      const bal = balance.get(a.id) ?? 0;
      const scheduled = data.withdrawals.filter((w) => w.accountId === a.id && (!w.startYear || w.startYear <= year))
        .reduce((s, w) => s + (w.repeat === "monthly" ? w.amount * 12 : w.amount), 0);
      const amount = scheduled || bal * pr.yield;
      const isPension = PENSION_TYPES.includes(a.type);
      const limit = isPension ? withdrawalLimit(bal, yearNo) : null;
      let tax = 0;
      if (a.type === "일반") { tax = dividendTax(amount); financial += amount; }
      else if (a.type === "ISA") tax = isaTax(amount);
      else {
        const retireShare = a.type === "DC" && p.dcRetirePrincipal ? Math.min(1, p.dcRetirePrincipal / Math.max(bal, 1)) : 0;
        retireRegion += amount * retireShare;
        privateTaxable += amount * (1 - retireShare);
      }
      if (!isPension) otherTax += tax;
      cells.push({ accountId: a.id, amount, tax, limit, overLimit: limit !== null && amount > limit + 1 });
      // 잔액 갱신: 계획 수익(분배금 포함)만큼 자라고 받은 만큼 준다 → 분배금만 받으면 원금은 (수익 − 분배율)만큼 자란다
      balance.set(a.id, Math.max(0, bal * (1 + pr.returnRate) - amount));
    }
    const np = npForYear(data, year);
    const ppt = privatePensionTax(privateTaxable, taxAge);
    // 퇴직금 재원: 퇴직소득세 금액을 모르므로 연금소득세율에 감면 비율을 곱하지 않고 보수적으로 연금소득세율을 쓴다
    const retireTax = retireRegion * pensionTaxRate(taxAge);
    const pensionTax = ppt.tax + retireTax;
    const pensionGross = privateTaxable + retireRegion;
    for (const c of cells) {
      const a = projections.find((x) => x.account.id === c.accountId)!.account;
      if (PENSION_TYPES.includes(a.type)) c.tax = pensionGross ? (pensionTax * c.amount) / pensionGross : 0;
    }
    const npTax = np ? publicPensionTax(np) : 0;
    const totalGross = cells.reduce((s, c) => s + c.amount, 0) + np;
    const totalTax = pensionTax + otherTax + npTax;
    out.push({
      year, age, cells, nationalPension: np, privateTaxable, method: ppt.method, totalGross, totalTax,
      netMonthly: (totalGross - totalTax) / 12,
      health: judgeHealth(np, financial, 0, privateTaxable + retireRegion),
    });
  }
  return out;
}

/** 세금이 가장 적게 나오는 인출 순서(쉬운 말). 퇴직금 원금 → 세액공제 안 받은 원금 → 1,500만 원까지 → 그 위. */
export function withdrawalOrder(data: AppData): string[] {
  const steps: string[] = [];
  const hasDc = data.accounts.some((a) => a.type === "DC" || a.type === "IRP");
  if (hasDc) steps.push(`퇴직금으로 받은 원금 부분 먼저 — 퇴직소득세의 ${Math.round(retireTaxPayRatio(1) * 100)}%만 내고(11년차부터 ${Math.round(retireTaxPayRatio(11) * 100)}%), 1,500만 원 기준에 안 들어가요`);
  steps.push("세액공제를 받지 않고 넣은 원금 — 세금이 없어요");
  steps.push(`그다음 세액공제 받은 돈·수익을 한 해 ${Math.round(PRIVATE_PENSION_THRESHOLD / 10_000).toLocaleString("ko-KR")}만 원까지 — 나이별 연금소득세(${Math.round(pensionTaxRate(60) * 1000) / 10}%~)`);
  steps.push("1,500만 원을 넘으면 16.5% 분리과세와 종합과세 중 적은 쪽을 고를 수 있어요");
  return steps;
}
