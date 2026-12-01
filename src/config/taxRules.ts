// 세법·제도 기준값. 계산 코드는 숫자를 직접 쓰지 않고 여기서만 읽는다.
// 모든 값은 웹 검색으로 확인했다(확인일 2026-12-01). 이전 파이썬판(v6, 2026-11-11 확인)의 값과 출처를 다시 확인한 것.
// 값이 바뀌면 이 파일만 고치고, PROGRESS.md "세법 확인 기록"에 출처·확인일을 남긴다.

/** 화면에 "○○○○년 ○월 기준 세법"으로 보여 줄 기준 */
export const TAX_BASE_LABEL = "2026년 12월";
export const TAX_CHECKED_AT = "2026-12-01";

// ── 연금 수령 세금 ───────────────────────────────────────────────────

/** 연금소득세율(지방소득세 포함, 연금 받는 해 나이 기준): 55~69세 5.5%, 70~79세 4.4%, 80세 이상 3.3%.
 *  소득세법 제129조 제1항 제5호의2. 확인: https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7888 ,
 *  https://car.withnews.kr/economy/private-pension-1500-tax (2026 현행, 변경 예정 없음) */
export const PENSION_TAX_RATES = [
  { minAge: 0, maxAge: 69, rate: 0.055 },
  { minAge: 70, maxAge: 79, rate: 0.044 },
  { minAge: 80, maxAge: 200, rate: 0.033 },
] as const;

/** 사적연금(연금저축·IRP·DC의 세액공제분+운용수익) 연 1,500만 원 이하만 저율. 2024-01-01부터(1,200만 → 1,500만).
 *  국민연금·퇴직금 재원은 넣지 않는다. 확인: https://brunch.co.kr/@noderesearch/39 , https://maily.so/pensionletter/posts/x1zgldx5rqg */
export const PRIVATE_PENSION_THRESHOLD = 15_000_000;
/** 1,500만 원을 넘으면 그 해 사적연금 전액을 16.5% 분리과세 또는 종합과세 중 고른다. 같은 출처. */
export const SEPARATE_TAX_RATE = 0.165;
/** 연금 수령 한도를 넘거나 연금 외로 꺼내면 기타소득세 16.5%(퇴직금 재원은 퇴직소득세 100%). */
export const NON_PENSION_TAX_RATE = 0.165;

/** 퇴직금 재원(이연퇴직소득)을 연금으로 받으면 퇴직소득세의 일부만 낸다(실제 수령 연차 기준).
 *  10년 이하 70%(30% 감면), 11~20년 60%(40% 감면), 21년 이상 50%(50% 감면, 2026-01-01 이후 수령분부터).
 *  소득세법 제129조 제1항 제5호(2025-12-23 개정, 2026-01-01 시행).
 *  확인: https://biz.sbs.co.kr/amp/article/20000289544 , https://www.law.go.kr/LSW/lsRvsDocInfoR.do?lsiSeq=280405 */
export const RETIRE_TAX_PAY_RATIO = [
  { maxYear: 10, ratio: 0.7 },
  { maxYear: 20, ratio: 0.6 },
  { maxYear: Infinity, ratio: 0.5 },
] as const;

/** 연금 수령 한도 = 연금계좌 평가액 ÷ (11 − 연금수령연차) × 120%. 11년차부터 한도 없음. 소득세법 시행령 제40조의2.
 *  확인: https://www.law.go.kr/lsLinkCommonInfo.do?lspttninfSeq=126411 */
export const WITHDRAWAL_LIMIT = { multiplier: 1.2, freeFromYear: 11 } as const;
/** 연금 수령 요건: 만 55세 이상 + 가입 5년 경과. 확인: https://sootax.co.kr/4031 */
export const PAYOUT_MIN_AGE = 55;
export const PAYOUT_MIN_YEARS = 5;

// ── 종합과세 계산용 ──────────────────────────────────────────────────

/** 종합소득세율(2023년 귀속부터). 소득세법 제55조 제1항. 확인: https://wikidocs.net/blog/@Insight_Lab/22783/ */
export const INCOME_TAX_BRACKETS = [
  { upto: 14_000_000, rate: 0.06 },
  { upto: 50_000_000, rate: 0.15 },
  { upto: 88_000_000, rate: 0.24 },
  { upto: 150_000_000, rate: 0.35 },
  { upto: 300_000_000, rate: 0.38 },
  { upto: 500_000_000, rate: 0.4 },
  { upto: 1_000_000_000, rate: 0.42 },
  { upto: Infinity, rate: 0.45 },
] as const;
/** 지방소득세 = 소득세의 10% */
export const LOCAL_TAX_RATIO = 0.1;
/** 연금소득공제(한도 900만 원). 소득세법 제47조의2. 확인: https://www.law.go.kr/법령/소득세법/제47조의2 */
export const PENSION_INCOME_DEDUCTION = [
  { upto: 3_500_000, base: 0, rate: 1 },
  { upto: 7_000_000, base: 3_500_000, rate: 0.4 },
  { upto: 14_000_000, base: 4_900_000, rate: 0.2 },
  { upto: Infinity, base: 6_300_000, rate: 0.1 },
] as const;
export const PENSION_INCOME_DEDUCTION_CAP = 9_000_000;
/** 본인 기본공제(국민연금 세금 대략 계산용). 소득세법 제50조 */
export const BASIC_DEDUCTION = 1_500_000;

// ── 계좌·투자 ────────────────────────────────────────────────────────

/** 퇴직연금(DC·IRP) 위험자산 한도 70%. 근로자퇴직급여 보장법 시행령. 확인: https://wikidocs.net/blog/@Insight_Lab/32343/ */
export const RETIRE_RISK_LIMIT = 0.7;
/** 일반계좌 분배금(배당소득) 원천징수 15.4%. 확인: https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7888 */
export const DIVIDEND_TAX_RATE = 0.154;
/** 금융소득 종합과세 기준 연 2,000만 원 */
export const FINANCIAL_INCOME_THRESHOLD = 20_000_000;
/** ISA: 비과세 한도(일반 200만·서민형 400만), 넘는 부분 9.9% 분리과세. 확인: https://ijamoa.com/guides/isa */
export const ISA_TAX_FREE = { general: 2_000_000, lowIncome: 4_000_000 } as const;
export const ISA_EXCESS_TAX_RATE = 0.099;
/** ISA 만기 자금을 60일 안에 연금계좌로 옮기면 옮긴 금액의 10%(최대 300만 원) 추가 세액공제 대상.
 *  확인: https://kbam.co.kr/pension/guide/isa-maturity-pension-transfer-tax-benefit
 *  (2026-08-03 세제개편안에 '생산적금융 ISA' 전환분 10% 추가안이 있으나 국회 통과 미확인 — https://www.crowe.com/kr/news/news20260806_kr) */
export const ISA_CONVERSION = { rate: 0.1, limit: 3_000_000, days: 60 } as const;

/** 세액공제: 연금저축 600만, IRP 합산 900만. 총급여 5,500만 원 이하(종합소득 4,500만 원 이하) 16.5%, 넘으면 13.2%(지방세 포함).
 *  2026-08 세제개편안도 기본 한도는 그대로. 확인: https://kbam.co.kr/pension/guide/pension-tax-deduction-refund-guide ,
 *  https://www.ytn.co.kr/_ln/0102_202608181109294670 */
export const TAX_CREDIT = {
  pensionSavingsLimit: 6_000_000,
  totalLimit: 9_000_000,
  rateHigh: 0.165,
  rateLow: 0.132,
  highSalaryLimit: 55_000_000,
  highIncomeLimit: 45_000_000, // 종합소득 기준은 블로그 출처뿐(v6에서도 미확인 표시)
} as const;

// ── 건강보험(퇴직 후 피부양자 유지) ─────────────────────────────────────

/** 피부양자 소득요건 연 2,000만 원(합산), 금융소득은 1,000만 원 넘으면 전액 반영, 사적연금(연금저축·IRP·DC)은 현재 미반영.
 *  보험료율 7.19%(2026년, 2027년 동결 — 2026-09-08 건강보험정책심의위원회).
 *  확인: https://www.make2t.kr/2026/10/health-insurance-dependent-eligibility.h(피부양자),
 *  https://biz.sbs.co.kr/amp/article/20000256236(사적연금 미반영), https://biz.sbs.co.kr/amp/article/20000333401(2027 동결) */
export const HEALTH = {
  dependentIncomeLimit: 20_000_000,
  financialIncomeFloor: 10_000_000,
  privatePensionIncluded: false,
  publicPensionRatioDependent: 1.0, // 블로그 출처뿐(미확인)
  publicPensionRatioRegional: 0.5,  // 블로그 출처뿐(미확인)
  premiumRate: 0.0719,
} as const;
