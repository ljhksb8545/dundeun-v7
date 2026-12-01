// 유형별 과거 통계 만들기: 대표 ETF의 실제 자료(public/data)로 연 실제 수익·최악일 때 손실·분배율을 계산해
// src/config/assumptions.ts를 다시 쓴다. 실행: npx tsx scripts/assumptions.ts  (먼저 npm run collect)
import { readFileSync, writeFileSync } from "node:fs";
import { annualize, totalReturn, trailingYield, yearsBefore, ymd, type Point } from "../src/domain/returns";

/** 유형별 대표 ETF(자료가 가장 긴 것 위주, 각 2개 평균). 바꾸면 이유를 PROGRESS.md에 적는다. */
const PROXIES: Record<string, string[]> = {
  // 채권·예금: 예금도 들어가는 자리라 단기·중기 채권으로(국고채10년은 2022년 -20% 하락으로 예금 자리에 맞지 않음)
  bond: ["214980", "136340"],      // KODEX 단기채권PLUS, RISE 중기우량회사채
  divgrowth: ["402970", "161510"], // ACE 미국배당다우존스(2021~), PLUS 고배당주(국내)
  growth: ["133690", "069500"],    // TIGER 미국나스닥100, KODEX 200
  reit: ["182480", "329200"],      // TIGER 미국MSCI리츠(합성 H), TIGER 리츠부동산인프라(2019~)
  cc: ["441640", "441680"],        // KODEX 미국배당커버드콜액티브, TIGER 미국나스닥100커버드콜(합성) — 2022-09~
};
/** 커버드콜은 상장이 짧아(2022-09~) 큰 하락장을 겪지 않았다 → 최악 손실을 배당성장의 0.75배보다 작게 보지 않는다 */
const CC_MDD_FLOOR_OF_DIVGROWTH = 0.75;

const list = JSON.parse(readFileSync("public/data/etf_list.json", "utf8")).items as { code: string; name: string; price: number }[];
const today = ymd(new Date());

function stats(code: string) {
  const h = JSON.parse(readFileSync(`public/data/etf/${code}.json`, "utf8")) as { p: Point[]; d: Point[] };
  const etf = list.find((e) => e.code === code)!;
  const first = h.p[0][0];
  const years = Math.min(10, (today - first) / 10000);
  const full = totalReturn(h.p, h.d, first, today)!;
  const five = totalReturn(h.p, h.d, yearsBefore(today, 5), today);
  // 최악일 때 손실: 분배금 재투자 기준 가치의 고점 대비 최대 하락
  let shares = 1, peak = 0, mdd = 0, di = 0;
  for (const [day, price] of h.p) {
    while (di < h.d.length && h.d[di][0] <= day) { shares += (shares * h.d[di][1]) / price; di++; }
    const v = shares * price;
    peak = Math.max(peak, v);
    mdd = Math.min(mdd, v / peak - 1);
  }
  return {
    code, name: etf.name, from: first, years: Math.round(years * 10) / 10,
    annual: annualize(full.total, years), annual5: five ? annualize(five.total, 5) : null,
    mdd, yield: (trailingYield(h.d, etf.price, today) ?? 0) / 100,
  };
}

const round = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;
const out: Record<string, unknown> = {};
const notes: string[] = [];
for (const [type, codes] of Object.entries(PROXIES)) {
  const s = codes.map(stats);
  const avg = (f: (x: (typeof s)[number]) => number) => s.reduce((a, x) => a + f(x), 0) / s.length;
  const annual = avg((x) => x.annual);
  const annual5 = s.every((x) => x.annual5 !== null) ? avg((x) => x.annual5!) : annual;
  out[type] = {
    expected: round(Math.min(annual, annual5)), // 계획에는 둘 중 낮은 쪽
    range: [round(Math.min(annual, annual5)), round(Math.max(annual, annual5))],
    mdd: round(avg((x) => x.mdd)),
    yield: round(avg((x) => x.yield)),
  };
  notes.push(...s.map((x) => `${type}: ${x.code} ${x.name} — ${String(x.from).slice(0, 4)}-${String(x.from).slice(4, 6)}부터 ${x.years}년, 연 실제 수익 ${(x.annual * 100).toFixed(1)}%, 최악 ${(x.mdd * 100).toFixed(1)}%, 1년 분배율 ${(x.yield * 100).toFixed(1)}%`));
}
const cc = out.cc as { mdd: number }, dg = out.divgrowth as { mdd: number };
if (cc.mdd > dg.mdd * CC_MDD_FLOOR_OF_DIVGROWTH) {
  notes.push(`cc: 관찰된 최악 손실 ${(cc.mdd * 100).toFixed(1)}%는 기간이 짧아 배당성장 최악 손실의 ${CC_MDD_FLOOR_OF_DIVGROWTH}배(${(dg.mdd * CC_MDD_FLOOR_OF_DIVGROWTH * 100).toFixed(1)}%)로 보수적으로 바꿈`);
  cc.mdd = round(dg.mdd * CC_MDD_FLOOR_OF_DIVGROWTH);
}

const file = `// 자동 생성 파일(scripts/assumptions.ts). 손으로 고치지 말고 스크립트를 다시 돌린다.
// 유형별 과거 통계: 대표 ETF의 실제 가격·분배금(Yahoo Finance 차트, 네이버 증권 목록)으로 계산. 기준일 ${today}.
// expected = 연 실제 수익(분배금 재투자)의 전체 기간·최근 5년 중 낮은 쪽(계획용), range = 두 값의 범위,
// mdd = 분배금 재투자 기준 고점 대비 최대 하락(최악일 때 손실), yield = 최근 1년 분배율. 모두 소수(0.05 = 5%).
// 주의: 2023-12 이전 자료는 주 단위라 최악 손실이 조금 덜 나올 수 있다. 과거 자료 기준 참고 정보이며 수익을 보장하지 않는다.
// 대표 ETF·기간:
${notes.map((n) => `//  - ${n}`).join("\n")}
import type { AssetType } from "../domain/types";

export interface TypeStats { expected: number; range: [number, number]; mdd: number; yield: number }

export const ASSUMPTIONS_AS_OF = ${today};
export const TYPE_STATS: Record<Exclude<AssetType, "cash">, TypeStats> = ${JSON.stringify(out, null, 2)};
/** 현금(예수금): 수익·손실 없음으로 본다 */
export const CASH_STATS: TypeStats = { expected: 0, range: [0, 0], mdd: 0, yield: 0 };
`;
writeFileSync("src/config/assumptions.ts", file);
console.log(file.split("import")[0]);
