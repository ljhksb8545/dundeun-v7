// 실제 수익(토탈 리턴): 분배금을 받은 날 그 가격으로 다시 샀다고 보고 계산한다. 순수 함수.
// 가격·분배금은 [YYYYMMDD 숫자, 값] 목록(날짜 오름차순). 수집기(scripts/collect)와 앱이 같이 쓴다.

export type Point = [number, number];

/** Date → 20261201 */
export function ymd(date: Date): number {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}
/** 20261201 → Date(그날 0시, 현지) */
export function fromYmd(n: number): Date {
  return new Date(Math.floor(n / 10000), Math.floor((n % 10000) / 100) - 1, n % 100);
}
/** n년 전 같은 날짜(YYYYMMDD) */
export function yearsBefore(n: number, years: number): number {
  return n - years * 10000;
}

/** 그 날짜 이전(포함) 마지막 가격 */
export function priceOnOrBefore(prices: Point[], day: number): number | null {
  let lo = 0, hi = prices.length - 1, found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (prices[mid][0] <= day) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return found >= 0 ? prices[found][1] : null;
}

/** 시작일 이후 첫 가격(시작일이 휴일일 때) */
function firstOnOrAfter(prices: Point[], day: number): Point | null {
  return prices.find((p) => p[0] >= day) ?? null;
}

export interface ReturnResult {
  total: number;      // 실제 수익(분배금 재투자, 소수: 0.12 = 12%)
  price: number;      // 가격만 본 수익
  distribution: number; // 그 기간 분배금 합 ÷ 시작 가격
  from: number;
  to: number;
}

/**
 * from~to 기간 실제 수익. 자료가 기간을 다 덮지 못하면(상장이 늦으면) null.
 * 분배금은 그날(배당락일) 종가로 다시 산다고 본다.
 */
export function totalReturn(prices: Point[], divs: Point[], from: number, to: number): ReturnResult | null {
  if (!prices.length || prices[0][0] > from + 7) return null; // 시작 시점 자료 없음(1주 여유)
  const start = firstOnOrAfter(prices, from);
  const endPrice = priceOnOrBefore(prices, to);
  if (!start || endPrice === null || start[0] > to) return null;
  let shares = 1;
  let distSum = 0;
  for (const [day, amount] of divs) {
    if (day <= start[0] || day > to) continue;
    const p = priceOnOrBefore(prices, day);
    if (!p) continue;
    shares += (shares * amount) / p;
    distSum += amount;
  }
  return {
    total: (shares * endPrice) / start[1] - 1,
    price: endPrice / start[1] - 1,
    distribution: distSum / start[1],
    from: start[0],
    to,
  };
}

/** 연평균으로 바꾸기: 3년 50% → 연 14.5% */
export function annualize(total: number, years: number): number {
  return Math.pow(1 + total, 1 / years) - 1;
}

/** 최근 1년 분배율(%) = 1년 분배금 합 ÷ 현재가 × 100 */
export function trailingYield(divs: Point[], price: number, today: number): number | null {
  if (!price) return null;
  const sum = divs.filter(([d]) => d > yearsBefore(today, 1) && d <= today).reduce((s, [, a]) => s + a, 0);
  return (sum / price) * 100;
}

/** 원금 감소를 따지는 분배 상품 기준: 1년 분배율 3% 이상 */
export const INCOME_YIELD_MIN = 3;

/**
 * 원금 감소 여부(분배금이 원금을 깎는지): 1년 분배율이 3% 이상인 분배 상품에서
 * 실제 수익이 분배율보다 크게 낮거나(가격이 분배만큼 빠짐) 마이너스면 true.
 * 분배가 거의 없는 성장형의 가격 하락은 '원금 감소'가 아니라 시장 손실이라 넣지 않는다.
 * gapPt: 분배율 − 실제 수익(%p)이 이 값 이상이면 '크게 낮음'.
 */
export function erodesPrincipal(totalPct: number | null, yieldPct: number | null, gapPt = 3): boolean {
  if (totalPct === null || yieldPct === null || yieldPct < INCOME_YIELD_MIN) return false;
  return totalPct < 0 || yieldPct - totalPct >= gapPt;
}

/** 1년 최고·최저와 지금 가격의 위치(0~100%) */
export function range52(prices: Point[], today: number): { high: number; low: number; position: number } | null {
  const year = prices.filter(([d]) => d > yearsBefore(today, 1) && d <= today);
  if (year.length < 20) return null;
  const high = Math.max(...year.map((p) => p[1]));
  const low = Math.min(...year.map((p) => p[1]));
  const last = year[year.length - 1][1];
  return { high, low, position: high === low ? 50 : ((last - low) / (high - low)) * 100 };
}
