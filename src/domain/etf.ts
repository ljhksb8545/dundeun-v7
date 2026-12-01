// 매일 받는 ETF 목록 한 줄(public/data/etf_list.json)의 모양.
import type { AssetType } from "./types";

/** ETF 유형(찾아보기 거르기용). 포트폴리오 유형 5개 + 파킹 */
export type EtfCategory = "divgrowth" | "cc" | "bond" | "parking" | "reit" | "growth";
export const ETF_CATEGORY_LABEL: Record<EtfCategory, string> = {
  divgrowth: "배당성장", cc: "커버드콜", bond: "채권", parking: "파킹", reit: "리츠", growth: "성장형",
};
/** ETF 유형 → 포트폴리오 유형(파킹은 채권·예금으로 본다) */
export function assetTypeOf(cat: EtfCategory | undefined): AssetType {
  if (!cat) return "growth";
  return cat === "parking" ? "bond" : cat;
}

export interface EtfInfo {
  code: string;
  name: string;
  brand: string;            // KODEX 등
  manager: string;          // 운용사
  category: EtfCategory;    // 유형(이름으로 정함, 자료로 바뀔 수 있음)
  safe: boolean;            // 퇴직연금 안전자산 후보(채권·채권혼합·파킹)
  listed: string | null;    // 상장일 YYYY-MM-DD
  price: number | null;     // 현재가(원, 마지막 종가)
  high52: number | null;    // 1년 최고가
  low52: number | null;     // 1년 최저가
  yieldPct: number | null;  // 최근 1년 분배율(%) = 1년 분배금 합 ÷ 현재가
  monthly: boolean;         // 월배당
  payTiming: "월중" | "월말" | null; // 분배금 기준일 시기
  fee: number | null;       // 총보수(연 %)
  aum: number | null;       // 순자산(억 원)
  ret1y: number | null;     // 실제 수익 1년(분배금 재투자, %)
  ret3y: number | null;     // 실제 수익 3년(연평균, %)
  delisted: boolean;        // 상장폐지
}
