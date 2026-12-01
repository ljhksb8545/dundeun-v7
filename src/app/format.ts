// 화면 숫자 표기(순수 함수): 쉬운 말과 원 단위.
export { wonLabel } from "../domain/holdingsView";

/** 1234567 → "1,234,567원" */
export const won = (n: number | null | undefined): string => (n === null || n === undefined || !Number.isFinite(n) ? "-" : `${Math.round(n).toLocaleString("ko-KR")}원`);
/** 4_567_890 → "457만 원"(만 원 반올림) */
export const man = (n: number | null | undefined): string => (n === null || n === undefined || !Number.isFinite(n) ? "-" : `${Math.round(n / 10_000).toLocaleString("ko-KR")}만 원`);
/** 큰 숫자용: 457 */
export const manNumber = (n: number): string => Math.round(n / 10_000).toLocaleString("ko-KR");
/** 0.1234 → "12.3%" */
export const pct = (ratio: number | null | undefined, digits = 1): string => (ratio === null || ratio === undefined || !Number.isFinite(ratio) ? "-" : `${(ratio * 100).toFixed(digits)}%`);
/** 이미 %인 숫자: 12.34 → "12.3%" */
export const pctOf = (percent: number | null | undefined, digits = 1): string => (percent === null || percent === undefined || !Number.isFinite(percent) ? "-" : `${percent.toFixed(digits)}%`);
/** 부호 있는 %: −2.1% / +3.0% */
export const signedPct = (percent: number | null | undefined, digits = 1): string => {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) return "-";
  const v = Number(percent.toFixed(digits));
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}%`;
};
/** 수량: 4,577주 */
export const shares = (n: number): string => `${n.toLocaleString("ko-KR", { maximumFractionDigits: 4 })}주`;
/** 날짜 "2026-12-01" → "12월 1일" */
export const md = (iso: string | null | undefined): string => {
  if (!iso) return "-";
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
};
/** 20261201 → "2026-12-01" */
export const ymdText = (n: number): string => `${Math.floor(n / 10000)}-${String(Math.floor((n % 10000) / 100)).padStart(2, "0")}-${String(n % 100).padStart(2, "0")}`;
