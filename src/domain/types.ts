// 든든연금 v7 데이터 형식. 화면·저장·계산이 모두 이 형식을 쓴다.

export const ACCOUNT_TYPES = ["연금저축", "IRP", "DC", "ISA", "일반"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
/** 연금계좌(연금 수령 세금 계산 대상) */
export const PENSION_TYPES: readonly AccountType[] = ["연금저축", "IRP", "DC"];
/** 퇴직연금(위험자산 70% 한도 대상) */
export const RETIRE_TYPES: readonly AccountType[] = ["IRP", "DC"];

export const OTHER_KINDS = ["예금", "이율보증형", "펀드", "채권"] as const;
export type OtherKind = (typeof OTHER_KINDS)[number];

/** 유형 5개 + 현금. 포트폴리오 제안·색 막대에 쓴다. */
export const ASSET_TYPES = ["bond", "divgrowth", "growth", "reit", "cc", "cash"] as const;
export type AssetType = (typeof ASSET_TYPES)[number];
export const ASSET_TYPE_LABEL: Record<AssetType, string> = {
  bond: "채권·예금", divgrowth: "배당성장", growth: "성장형", reit: "리츠", cc: "커버드콜", cash: "현금",
};

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  order: number;
  createdAt: string;
}

/** 보유 종목. 같은 계좌 안에서 종목코드가 기준(id = 계좌id:종목코드). */
export interface Holding {
  id: string;
  accountId: string;
  code: string;          // 6자리, 앞 0 보존(예: 069500, 0008S0)
  name: string;
  qty: number;
  avgPrice: number;      // 평균 매입 단가(원)
  curPrice?: number;     // 마지막으로 알고 있는 현재가(원)
  priceAsOf?: string;    // 현재가 기준 시각(ISO)
  updatedAt: string;
}

/** 기타 상품: 예금·이율보증형·펀드·채권 */
export interface OtherAsset {
  id: string;
  accountId: string;
  name: string;
  kind: OtherKind;
  amount: number;        // 현재 금액(원)
  rate: number | null;   // 연 금리 %(없으면 null)
  maturity: string | null; // 만기일 YYYY-MM-DD
  updatedAt: string;
}

/** 계좌 예수금 */
export interface Cash {
  accountId: string;
  amount: number;
  updatedAt: string;
}

/** 정기 인출(예: 매년 1월 5일 IRP 500만 원) */
export interface Withdrawal {
  id: string;
  accountId: string;
  repeat: "yearly" | "monthly";
  month: number;         // 1~12(매월이면 무시)
  day: number;           // 1~31
  amount: number;
  startYear: number | null; // 이 해부터(없으면 바로)
  note: string;
}

/** 월별 계좌 평가액 기록(원금 지킴이). id = 계좌id:YYYY-MM */
export interface Snapshot {
  id: string;
  accountId: string;
  month: string;         // YYYY-MM
  value: number;         // 그 달 마지막 기록 총평가액(종목+기타+예수금)
  inflow: number;        // 그 달 입금(+)·인출(-) 합(사용자가 적은 값, 원금 증감 보정용)
  recordedAt: string;
}

/** 엑셀 열 설정 기억(머리글 모양별) */
export interface ImportProfile {
  id: string;            // 머리글 서명
  columns: Partial<Record<ImportField, number>>;
  savedAt: string;
}
export type ImportField = "name" | "code" | "qty" | "avgPrice" | "curPrice" | "value" | "cash";

/** 사용자 설정·프로필(이 앱에서 계산에 쓰는 입력값) */
export interface Profile {
  birthYear: number | null;
  retireYm: string;            // 퇴직 연월 "2030-12"
  targetMonthly: number;       // 목표 세후 월 수령액(원)
  nationalPensionMonthly: number; // 국민연금 예상 월액(세전, 원)
  nationalPensionStartYm: string; // "2035-11"
  monthlyContribution: number; // 퇴직 전까지 매달 더 넣는 금액(원)
  lossTolerance: number | null;   // 최악일 때 견딜 수 있는 손실(원)
  dcRetirePrincipal: number | null; // DC 안 퇴직금 원금(모르면 null → 보수적으로)
}

export const DEFAULT_PROFILE: Profile = {
  birthYear: null,
  retireYm: "2030-12",
  targetMonthly: 5_000_000,
  nationalPensionMonthly: 0,
  nationalPensionStartYm: "2035-11",
  monthlyContribution: 0,
  lossTolerance: null,
  dcRetirePrincipal: null,
};

/** 백업 파일 한 개에 들어가는 전체 데이터 */
export interface AppData {
  accounts: Account[];
  holdings: Holding[];
  otherAssets: OtherAsset[];
  cash: Cash[];
  withdrawals: Withdrawal[];
  snapshots: Snapshot[];
  importProfiles: ImportProfile[];
  profile: Profile;
}

export function emptyData(): AppData {
  return { accounts: [], holdings: [], otherAssets: [], cash: [], withdrawals: [], snapshots: [], importProfiles: [], profile: { ...DEFAULT_PROFILE } };
}
