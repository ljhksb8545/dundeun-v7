// 원금 지킴이(순수 함수): 매달 기록한 총평가액에서 입금·인출을 빼고 원금이 줄고 있는지 본다.
import type { Snapshot } from "./types";

export interface MonthPoint { month: string; value: number; inflow: number }
export interface GuardResult {
  series: MonthPoint[];          // 월별 전체 계좌 합계
  changePct: number | null;      // 최근 n개월 원금 증감(%)(입출금 보정)
  months: number;                // 실제로 비교한 개월 수
  eroding: boolean;              // 원금 감소 중
  message: string;
}

/** 계좌별 월 기록 → 월별 합계. 어떤 계좌가 그 달 기록이 없으면 그 계좌의 직전 값을 쓴다. */
export function monthlyTotals(snapshots: Snapshot[]): MonthPoint[] {
  const months = [...new Set(snapshots.map((s) => s.month))].sort();
  const accounts = [...new Set(snapshots.map((s) => s.accountId))];
  const last = new Map<string, number>();
  return months.map((month) => {
    let value = 0, inflow = 0;
    for (const a of accounts) {
      const s = snapshots.find((x) => x.accountId === a && x.month === month);
      if (s) { last.set(a, s.value); inflow += s.inflow; }
      value += last.get(a) ?? 0;
    }
    return { month, value, inflow };
  });
}

/**
 * 최근 n개월 원금 증감: (지금 값 − n개월 전 값 − 그 사이 입금 + 인출) ÷ n개월 전 값.
 * 기록이 2달 미만이면 판단하지 않는다.
 */
export function principalGuard(snapshots: Snapshot[], window = 6): GuardResult {
  const series = monthlyTotals(snapshots);
  if (series.length < 2) {
    return { series, changePct: null, months: 0, eroding: false, message: "두 달 이상 잔고를 기록하면 원금이 지켜지는지 보여 드려요." };
  }
  const end = series[series.length - 1];
  const startIdx = Math.max(0, series.length - 1 - window);
  const start = series[startIdx];
  const flows = series.slice(startIdx + 1).reduce((s, p) => s + p.inflow, 0);
  const changePct = start.value ? ((end.value - start.value - flows) / start.value) * 100 : null;
  const months = series.length - 1 - startIdx;
  const eroding = changePct !== null && changePct < 0;
  const message = changePct === null ? "" : eroding
    ? `최근 ${months}개월 원금이 ${Math.abs(changePct).toFixed(1)}% 줄었어요. 분배금이 원금을 깎고 있는지 종목을 확인해 보세요.`
    : `최근 ${months}개월 원금이 ${changePct.toFixed(1)}% 늘었어요. 분배금을 받으면서도 원금이 지켜지고 있어요.`;
  return { series, changePct, months, eroding, message };
}
