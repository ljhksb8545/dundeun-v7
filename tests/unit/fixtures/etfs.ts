// 시험용 ETF 목록(실제 이름 몇 개 + 채우기용 1,200개)
import type { EtfInfo } from "../../../src/domain/etf";

const base = (code: string, name: string, extra: Partial<EtfInfo> = {}): EtfInfo => ({
  code, name, brand: name.split(" ")[0], manager: "", category: "growth", safe: false, listed: null, price: 10000,
  high52: null, low52: null, yieldPct: null, monthly: false, payTiming: null, fee: null, aum: null, ret1y: null, ret3y: null,
  delisted: false, ...extra,
});

export const REAL: EtfInfo[] = [
  base("489250", "KODEX 미국배당다우존스", { category: "divgrowth", monthly: true }),
  base("0046A0", "KODEX 미국배당다우존스타겟커버드콜", { category: "cc", monthly: true }),
  base("441640", "KODEX 미국배당커버드콜액티브", { category: "cc", monthly: true }),
  base("379800", "KODEX 미국S&P500", {}),
  base("379810", "KODEX 미국나스닥100", {}),
  base("0005A0", "KODEX 미국S&P500데일리커버드콜OTM", { category: "cc" }),
  base("069500", "KODEX 200", {}),
  base("458730", "TIGER 미국배당다우존스", { category: "divgrowth", monthly: true }),
  base("0008S0", "TIGER 미국배당다우존스타겟데일리커버드콜", { category: "cc", monthly: true }),
  base("360750", "TIGER 미국S&P500", {}),
  base("446720", "SOL 미국배당다우존스", { category: "divgrowth", monthly: true }),
  base("475080", "KODEX 테슬라커버드콜채권혼합액티브", { category: "cc", safe: true }),
  base("453850", "ACE 미국30년국채액티브(H)", { category: "bond", safe: true }),
  base("489030", "PLUS 고배당주위클리커버드콜", { category: "cc" }),
  base("0040X0", "SOL 팔란티어미국채커버드콜혼합", { category: "cc" }),
  base("999990", "KODEX 미국배당옛종목", { delisted: true }),
];

export const BIG: EtfInfo[] = [
  ...REAL,
  ...Array.from({ length: 1200 }, (_, i) => base(String(100000 + i), `${["RISE", "PLUS", "ACE", "HANARO"][i % 4]} 테스트지수${i} 채권혼합`)),
];
