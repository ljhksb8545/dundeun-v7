// 보유 자산을 유형·금액으로 묶는다(순수 함수). 내 종목 요약 한 줄·내 목표·포트폴리오 제안이 같이 쓴다.
import { TYPE_STATS } from "../config/assumptions";
import { assetTypeOf, type EtfInfo } from "./etf";
import { erodesPrincipal } from "./returns";
import type { Account, AppData, AssetType, Holding, OtherAsset } from "./types";

export type EtfMap = Map<string, EtfInfo>;
export const toEtfMap = (list: EtfInfo[]): EtfMap => new Map(list.map((e) => [e.code, e]));

/** 한 종목의 현재 평가액(현재가: 시장 자료 → 저장된 값 → 평단) */
export function holdingValue(h: Holding, etfs: EtfMap): number {
  const price = etfs.get(h.code)?.price || h.curPrice || h.avgPrice;
  return h.qty * price;
}

export function holdingType(h: Holding, etfs: EtfMap): AssetType {
  return assetTypeOf(etfs.get(h.code)?.category);
}

/** 기타 상품 유형: 예금·이율보증형·채권은 채권·예금, 펀드는 성장형으로 본다 */
export function otherType(o: OtherAsset): AssetType {
  return o.kind === "펀드" ? "growth" : "bond";
}

/** 연 분배율(소수): ETF 실제 1년 분배율 → 없으면 유형 평균. 기타 상품은 금리. */
export function holdingYield(h: Holding, etfs: EtfMap): number {
  const e = etfs.get(h.code);
  if (e?.yieldPct !== null && e?.yieldPct !== undefined) return e.yieldPct / 100;
  const t = holdingType(h, etfs);
  return t === "cash" ? 0 : TYPE_STATS[t].yield;
}

export interface Position {
  accountId: string;
  key: string;
  name: string;
  code: string | null;
  type: AssetType;
  value: number;
  yield: number;          // 연 분배율(소수)
  monthlyDist: number;    // 월 예상 분배금(세전)
  ret1y: number | null;   // 실제 수익 1년(%)
  eroding: boolean;       // 원금 감소(실제 수익이 분배율보다 크게 낮거나 마이너스)
  delisted: boolean;
  safe: boolean;          // 퇴직연금 안전자산
}

/** 계좌별 모든 자산(종목·기타 상품·예수금)을 같은 모양으로 */
export function positions(data: AppData, etfs: EtfMap): Position[] {
  const out: Position[] = [];
  for (const h of data.holdings) {
    const e = etfs.get(h.code);
    const value = holdingValue(h, etfs);
    const y = holdingYield(h, etfs);
    out.push({
      accountId: h.accountId, key: h.id, name: e?.name ?? h.name, code: h.code || null, type: holdingType(h, etfs),
      value, yield: y, monthlyDist: (value * y) / 12, ret1y: e?.ret1y ?? null,
      eroding: erodesPrincipal(e?.ret1y ?? null, e?.yieldPct ?? null), delisted: !!e?.delisted, safe: !!e?.safe,
    });
  }
  for (const o of data.otherAssets) {
    const y = (o.rate ?? 0) / 100;
    out.push({
      accountId: o.accountId, key: o.id, name: o.name, code: null, type: otherType(o), value: o.amount, yield: y,
      monthlyDist: (o.amount * y) / 12, ret1y: null, eroding: false, delisted: false, safe: o.kind !== "펀드",
    });
  }
  for (const c of data.cash) {
    if (c.amount > 0) out.push({ accountId: c.accountId, key: `cash:${c.accountId}`, name: "예수금", code: null, type: "cash", value: c.amount, yield: 0, monthlyDist: 0, ret1y: null, eroding: false, delisted: false, safe: true });
  }
  return out;
}

export interface Summary {
  total: number;
  byType: Record<AssetType, number>;
  monthlyDist: number;     // 월 예상 분배금(세전)
  erodingCount: number;
}

export function summarize(list: Position[]): Summary {
  const byType = { bond: 0, divgrowth: 0, growth: 0, reit: 0, cc: 0, cash: 0 } as Record<AssetType, number>;
  let total = 0, monthlyDist = 0, erodingCount = 0;
  for (const p of list) {
    byType[p.type] += p.value;
    total += p.value;
    monthlyDist += p.monthlyDist;
    if (p.eroding) erodingCount++;
  }
  return { total, byType, monthlyDist, erodingCount };
}

/** 퇴직연금 계좌의 위험자산 비중(안전자산 = 채권·예금·파킹·채권혼합·현금) */
export function riskRatio(account: Account, list: Position[]): number {
  const mine = list.filter((p) => p.accountId === account.id);
  const total = mine.reduce((s, p) => s + p.value, 0);
  if (!total) return 0;
  const risky = mine.filter((p) => !(p.safe || p.type === "bond" || p.type === "cash")).reduce((s, p) => s + p.value, 0);
  return risky / total;
}

/** "총 3억 2,000만 원" 같은 쉬운 금액 */
export function wonLabel(n: number): string {
  const v = Math.round(n);
  const sign = v < 0 ? "−" : "";
  const a = Math.abs(v);
  if (a < 10_000) return `${sign}${a.toLocaleString("ko-KR")}원`;
  const eok = Math.floor(a / 100_000_000);
  const man = Math.floor((a % 100_000_000) / 10_000);
  if (eok && man) return `${sign}${eok}억 ${man.toLocaleString("ko-KR")}만 원`;
  if (eok) return `${sign}${eok}억 원`;
  return `${sign}${man.toLocaleString("ko-KR")}만 원`;
}
