// 포트폴리오 제안(순수 함수): 유형 5개의 과거 통계로 5% 단위 비중을 모두 따져 안정형·중간형·조금 공격형 3가지를 고른다.
// 과거 자료 기준 참고 정보이며 수익을 보장하지 않는다. "사세요/파세요"가 아니라 "후보"로만 보여 준다.
import { TYPE_STATS } from "../config/assumptions";
import { RETIRE_RISK_LIMIT } from "../config/taxRules";
import type { EtfInfo } from "./etf";
import { assetTypeOf } from "./etf";
import { erodesPrincipal } from "./returns";
import { PROJECTION_CAP } from "./income";
import type { Position } from "./holdingsView";
import { RETIRE_TYPES, type AppData, type AssetType } from "./types";

export const MIX_TYPES = ["bond", "divgrowth", "growth", "reit", "cc"] as const;
export type MixType = (typeof MIX_TYPES)[number];
export type Mix = Record<MixType, number>; // 소수, 합 1

export const PROFILES = [
  { id: "stable", label: "안정형", factor: 0.6 },
  { id: "middle", label: "중간형", factor: 1 },
  { id: "growth", label: "조금 공격형", factor: 1.5 },
] as const;
export type ProfileId = (typeof PROFILES)[number]["id"];

const planned = (t: MixType) => Math.min(TYPE_STATS[t].expected, PROJECTION_CAP);

/** 5% 단위로 합이 100%인 모든 비중(10,626가지) */
export function allMixes(step = 0.05): Mix[] {
  const units = Math.round(1 / step);
  const out: Mix[] = [];
  for (let a = 0; a <= units; a++)
    for (let b = 0; a + b <= units; b++)
      for (let c = 0; a + b + c <= units; c++)
        for (let d = 0; a + b + c + d <= units; d++) {
          const e = units - a - b - c - d;
          out.push({ bond: a * step, divgrowth: b * step, growth: c * step, reit: d * step, cc: e * step });
        }
  return out;
}

export interface MixStats {
  plannedReturn: number;      // 계획용 연 실제 수익(유형별 연 7% 상한)
  rangeLow: number;           // 과거 연 실제 수익 범위
  rangeHigh: number;
  mdd: number;                // 최악일 때 손실(음수, 유형별 최악 손실을 그대로 더한 보수적 값)
  yield: number;              // 연 분배율
}

export function mixStats(mix: Mix): MixStats {
  let plannedReturn = 0, rangeLow = 0, rangeHigh = 0, mdd = 0, y = 0;
  for (const t of MIX_TYPES) {
    const w = mix[t], s = TYPE_STATS[t];
    plannedReturn += w * planned(t);
    rangeLow += w * s.range[0];
    rangeHigh += w * s.range[1];
    mdd += w * s.mdd;
    y += w * s.yield;
  }
  return { plannedReturn, rangeLow, rangeHigh, mdd, yield: y };
}

export interface PortfolioInput {
  total: number;              // 지금 총자산
  retireShare: number;        // DC·IRP가 총자산에서 차지하는 비중
  lossTolerance: number;      // 최악일 때 견딜 수 있는 손실(원)
}

/**
 * 조건을 지키는 조합 중 계획 실제 수익이 가장 높은 것. 조건:
 * ① 최악일 때 손실 금액 ≤ 견딜 손실 × 배수 ② DC·IRP 위험자산 70% 한도(안전자산 = 채권·예금이 퇴직연금의 30% 이상)
 * ③ 분배율 ≤ 계획 실제 수익(분배금이 원금을 깎지 않게 — 커버드콜 비중 제한)
 */
export function bestMix(input: PortfolioInput, factor: number, mixes = allMixes()): { mix: Mix; stats: MixStats } | null {
  const limit = input.lossTolerance * factor;
  let best: { mix: Mix; stats: MixStats } | null = null;
  for (const mix of mixes) {
    const s = mixStats(mix);
    if (Math.abs(s.mdd) * input.total > limit + 1) continue;
    if (mix.bond + 1e-9 < (1 - RETIRE_RISK_LIMIT) * input.retireShare) continue;
    if (s.yield > s.plannedReturn + 1e-9) continue;
    if (!best || s.plannedReturn > best.stats.plannedReturn + 1e-12
      || (Math.abs(s.plannedReturn - best.stats.plannedReturn) < 1e-12 && s.mdd > best.stats.mdd)) best = { mix, stats: s };
  }
  return best;
}

export interface Suggestion {
  id: ProfileId;
  label: string;
  mix: Mix | null;
  stats: MixStats | null;
  worstLoss: number | null;   // 원
  overLimit: boolean;         // 견딜 손실을 넘는다
  bestFit: boolean;
}

/** 3가지 카드. 안정형·중간형·조금 공격형은 견딜 손실의 0.6·1·1.5배 안에서 고른다(공격형은 견딜 손실을 넘을 수 있어 "한도 초과"로 표시). */
export function suggest(input: PortfolioInput, netMonthlyOf: (mix: Mix, stats: MixStats) => number, target: number): Suggestion[] {
  const mixes = allMixes();
  const cards: (Suggestion & { net: number | null })[] = PROFILES.map((p) => {
    const found = bestMix(input, p.factor, mixes);
    const worstLoss = found ? Math.abs(found.stats.mdd) * input.total : null;
    return {
      id: p.id, label: p.label, mix: found?.mix ?? null, stats: found?.stats ?? null, worstLoss,
      overLimit: worstLoss !== null && worstLoss > input.lossTolerance + 1, bestFit: false,
      net: found ? netMonthlyOf(found.mix, found.stats) : null,
    };
  });
  // 가장 맞음: 한도 안 카드 중 목표에 닿는 가장 안전한 것, 없으면 한도 안에서 월 수령액이 가장 큰 것
  const ok = cards.filter((c) => c.mix && !c.overLimit);
  const reach = ok.filter((c) => (c.net ?? 0) >= target);
  const pick = reach[0] ?? ok.sort((a, b) => (b.net ?? 0) - (a.net ?? 0))[0];
  if (pick) pick.bestFit = true;
  return cards.map(({ net: _net, ...c }) => c);
}

/** 지금 보유의 유형 비중(현금은 채권·예금으로 본다) */
export function currentMix(pos: Position[]): Mix {
  const total = pos.reduce((s, p) => s + p.value, 0) || 1;
  const m: Mix = { bond: 0, divgrowth: 0, growth: 0, reit: 0, cc: 0 };
  for (const p of pos) m[p.type === "cash" ? "bond" : (p.type as MixType)] += p.value / total;
  return m;
}

export interface MixChange { type: MixType; from: number; to: number; amount: number } // amount: +늘릴 금액 / −줄일 금액

/** 지금과 고른 카드의 차이(줄일 것 / 늘릴 것) */
export function mixChanges(now: Mix, target: Mix, total: number): MixChange[] {
  return MIX_TYPES.map((t) => ({ type: t, from: now[t], to: target[t], amount: (target[t] - now[t]) * total }))
    .filter((c) => Math.abs(c.amount) >= total * 0.01)
    .sort((a, b) => a.amount - b.amount);
}

/** 계좌에 넣을 수 있는지(연금계좌는 레버리지·인버스 제외, 퇴직연금 안전자산 자리에는 안전자산만) */
export function eligibleFor(etf: EtfInfo, accountType: string, needSafe: boolean): boolean {
  if (etf.delisted) return false;
  if (accountType !== "일반" && /레버리지|인버스|2X|3X/i.test(etf.name)) return false;
  if (needSafe && !etf.safe) return false;
  return true;
}

/**
 * 교체 후보(최대 3개): 원하는 유형에서, 이 계좌에 넣을 수 있고, 원금 감소가 아닌 ETF를
 * 순자산이 큰 순(많이 쓰이는 대표 상품 먼저) → 보수 낮은 순으로. 순자산 500억 원 미만은 뺀다.
 * 지난 수익이 높은 순으로 고르면 좁은 테마 상품만 올라와서(2026-12-01 확인) 쓰지 않는다. "후보"일 뿐이다.
 */
export function replacementCandidates(etfs: EtfInfo[], type: AssetType, accountType: string, needSafe: boolean, excludeCodes: string[] = []): EtfInfo[] {
  return etfs
    .filter((e) => assetTypeOf(e.category) === type && !excludeCodes.includes(e.code) && eligibleFor(e, accountType, needSafe))
    .filter((e) => (e.aum ?? 0) >= 500)
    .filter((e) => !erodesPrincipal(e.ret1y, e.yieldPct))
    .sort((a, b) => (b.aum ?? 0) - (a.aum ?? 0) || (a.fee ?? 9) - (b.fee ?? 9))
    .slice(0, 3);
}

export interface SplitStep { month: string; amount: number }

/** 나눠 사기: 바꾸는 금액을 3~6개월로 나눈다(총자산의 10% 이상이면 6개월). */
export function splitPlan(amount: number, total: number, start: Date): SplitStep[] {
  const months = amount >= total * 0.1 ? 6 : 3;
  const each = Math.round(amount / months / 10_000) * 10_000;
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth() + i, 1);
    const last = i === months - 1;
    return { month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, amount: last ? Math.round(amount - each * (months - 1)) : each };
  });
}

/** 나눠 사기 규칙(가격 위치에 따라 그 달 금액 조절) — 규칙 문장 */
export const SPLIT_RULES = [
  "가격이 1년 범위의 아래 30% 안이면 그 달은 1.5배",
  "가격이 1년 범위의 위 10% 안(고점 근처)이면 그 달은 절반, 남은 돈은 다음 달로",
  "그 밖에는 정한 금액 그대로",
];

/** 1년 범위에서 지금 가격 위치 설명. "살 만하다/아니다"를 단정하지 않는다. */
export function rangeLabel(position: number): string {
  const top = Math.round(100 - position);
  if (position >= 90) return `1년 중 상위 ${Math.max(top, 1)}% · 고점 근처예요 — 한 번에 사기보다 나눠 사는 방법도 있어요`;
  if (position <= 30) return `1년 중 하위 ${Math.round(position)}% · 저점 근처예요`;
  return `1년 범위의 ${Math.round(position)}% 위치예요`;
}

/** DC·IRP가 총자산에서 차지하는 비중 */
export function retireShareOf(data: AppData, pos: Position[]): number {
  const total = pos.reduce((s, p) => s + p.value, 0);
  if (!total) return 0;
  const ids = new Set(data.accounts.filter((a) => RETIRE_TYPES.includes(a.type)).map((a) => a.id));
  return pos.filter((p) => ids.has(p.accountId)).reduce((s, p) => s + p.value, 0) / total;
}
