// 시장 데이터 만들기(순수 함수). 받아 온 원자료 → etf_list.json·etf/<코드>.json·rates.json·meta.json 모양.
import { brandOf } from "../../src/config/brands";
import type { EtfCategory, EtfInfo } from "../../src/domain/etf";
import { annualize, range52, totalReturn, trailingYield, yearsBefore, type Point } from "../../src/domain/returns";

// ── 네이버 ETF 목록 ─────────────────────────────────────────────────
export interface NaverListRow { itemcode: string; itemname: string; etfTabCode: number; nowVal: number; nav: number; marketSum: number }

/** finance.naver.com/api/sise/etfItemList.nhn 응답 → 목록 */
export function parseNaverList(json: unknown): NaverListRow[] {
  const list = (json as { result?: { etfItemList?: NaverListRow[] } })?.result?.etfItemList;
  if (!Array.isArray(list)) throw new Error("네이버 ETF 목록 응답 모양이 달라요.");
  return list.filter((r) => r && r.itemcode && r.itemname);
}

// ── 네이버 종목 요약(총보수·운용사·순자산) ──────────────────────────────
export interface NaverInfo { manager: string | null; fee: number | null; aum: number | null; yieldTtm: number | null }

/** "4조 6,321억" → 46321(억 원) */
export function parseEok(text: unknown): number | null {
  if (typeof text !== "string" || !text.trim()) return null;
  const jo = /([\d,.]+)\s*조/.exec(text);
  const eok = /([\d,.]+)\s*억/.exec(text);
  const n = (s?: string) => (s ? Number(s.replace(/,/g, "")) : 0);
  const value = n(jo?.[1]) * 10000 + n(eok?.[1]);
  return value > 0 ? value : null;
}

/** m.stock.naver.com/api/stock/<코드>/integration 응답 → 요약 */
export function parseNaverInfo(json: unknown): NaverInfo {
  const k = (json as { etfKeyIndicator?: Record<string, unknown> })?.etfKeyIndicator ?? {};
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    manager: typeof k.issuerName === "string" ? k.issuerName : null,
    fee: num(k.totalFee),
    aum: parseEok(k.totalNav) ?? parseEok(k.marketValue),
    yieldTtm: num(k.dividendYieldTtm),
  };
}

// ── Yahoo 가격·분배금 ───────────────────────────────────────────────
export interface History { p: Point[]; d: Point[]; firstTrade: number | null }

const toYmdKst = (sec: number) => {
  const d = new Date((sec + 9 * 3600) * 1000); // 한국 시간 기준 날짜
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
};

/** query1.finance.yahoo.com/v8/finance/chart/<코드>.KS?range=10y&interval=1d&events=div 응답 → 이력.
 * range=max는 월 단위로 바뀌어 오므로(2026-12-01 확인) 10년 일별을 쓴다. 상장일은 meta.firstTradeDate. */
export function parseYahooChart(json: unknown): History {
  const res = (json as { chart?: { result?: unknown[] } })?.chart?.result?.[0] as
    | { timestamp?: number[]; meta?: { firstTradeDate?: number }; indicators?: { quote?: { close?: (number | null)[] }[] }; events?: { dividends?: Record<string, { amount: number; date: number }> } }
    | undefined;
  if (!res) throw new Error("Yahoo 응답에 자료가 없어요.");
  const ts = res.timestamp ?? [];
  const close = res.indicators?.quote?.[0]?.close ?? [];
  const byDay = new Map<number, number>();
  ts.forEach((t, i) => {
    const c = close[i];
    if (typeof c === "number" && c > 0) byDay.set(toYmdKst(t), Math.round(c * 100) / 100);
  });
  const p = [...byDay.entries()].sort((a, b) => a[0] - b[0]) as Point[];
  const d = Object.values(res.events?.dividends ?? {})
    .filter((x) => x && x.amount > 0)
    .map((x) => [toYmdKst(x.date), x.amount] as Point)
    .sort((a, b) => a[0] - b[0]);
  return { p, d, firstTrade: res.meta?.firstTradeDate ? toYmdKst(res.meta.firstTradeDate) : null };
}

/** 그날 가격의 20%가 넘는 분배금 한 건은 자료 오류로 보고 버린다(예: 381560 2026-04-29 주당 287,320원, Yahoo 자료 오류).
 *  ETF 분배금은 한 번에 가격의 몇 % 수준이다. (정리한 이력, 버린 건) */
export function cleanDividends(h: History, maxRatio = 0.2): { hist: History; dropped: Point[] } {
  const dropped: Point[] = [];
  const d = h.d.filter(([day, amount]) => {
    const price = [...h.p].reverse().find(([x]) => x <= day)?.[1] ?? h.p[0]?.[1];
    const ok = !price || amount / price <= maxRatio;
    if (!ok) dropped.push([day, amount]);
    return ok;
  });
  return { hist: { ...h, d }, dropped };
}

/** 월요일 시작 주 번호 */
const weekKey = (n: number) => Math.floor((Date.UTC(Math.floor(n / 10000), Math.floor((n % 10000) / 100) - 1, n % 100) / 86400000 + 3) / 7);

/** 파일 크기를 줄인다: 최근 3년은 날마다, 그 전은 첫 값 + 주마다 마지막 거래일 값. (수익 계산은 줄이기 전 자료로 한다) */
export function downsample(p: Point[], today: number): Point[] {
  const cut = yearsBefore(today, 3);
  const old = p.filter(([d]) => d < cut);
  const recent = p.filter(([d]) => d >= cut);
  const weekly: Point[] = [];
  old.forEach((pt, i) => {
    const next = old[i + 1];
    if (!next || weekKey(pt[0]) !== weekKey(next[0])) weekly.push(pt);
  });
  if (old.length && weekly[0] !== old[0]) weekly.unshift(old[0]);
  return [...weekly, ...recent];
}

// ── 유형 정하기(이름 기준) ─────────────────────────────────────────────
const has = (name: string, words: string[]) => words.some((w) => name.toUpperCase().includes(w.toUpperCase()));
const PARKING = ["KOFR", "CD금리", "머니마켓", "단기통안", "초단기", "MMF", "금리액티브", "CD1년", "단기자금"];
const CC = ["커버드콜", "프리미엄", "타겟위클리", "위클리커버드", "BUYWRITE"];
const REIT = ["리츠", "REIT", "부동산", "인프라"];
const BOND = ["채권", "국채", "국고채", "회사채", "금융채", "국공채", "미국채", "통안채", "단기채", "TREASURY"];
const DIV = ["배당", "SCHD", "DIVIDEND", "인컴"];
const NOT_SAFE = ["레버리지", "인버스", "2X", "3X"];

/** 이름(과 네이버 분류 번호)으로 유형을 정한다. 퇴직연금 안전자산 후보는 채권·채권혼합·파킹. */
export function classify(name: string, tabCode?: number): { category: EtfCategory; safe: boolean } {
  let category: EtfCategory;
  if (has(name, PARKING)) category = "parking";
  else if (has(name, CC)) category = "cc";
  else if (has(name, REIT)) category = "reit";
  else if (has(name, BOND) || tabCode === 6) category = "bond";
  else if (has(name, DIV)) category = "divgrowth";
  else category = "growth";
  const safe = !has(name, NOT_SAFE) && (category === "parking" || has(name, ["채권혼합"]) || (category === "bond" && !has(name, ["주식"])));
  return { category, safe };
}

// ── 한 종목 요약 ──────────────────────────────────────────────────────
export function summarize(row: NaverListRow, hist: History | null, info: NaverInfo | null, today: number): EtfInfo {
  const brand = brandOf(row.itemname);
  const { category, safe } = classify(row.itemname, row.etfTabCode);
  const price = row.nowVal || (hist?.p.at(-1)?.[1] ?? null);
  const p = hist?.p ?? [];
  const d = hist?.d ?? [];
  const r52 = range52(p, today);
  const r1 = totalReturn(p, d, yearsBefore(today, 1), today);
  const r3 = totalReturn(p, d, yearsBefore(today, 3), today);
  const lastYearDivs = d.filter(([day]) => day > yearsBefore(today, 1));
  const monthly = lastYearDivs.length >= 11;
  const timingDays = lastYearDivs.map(([day]) => day % 100);
  const payTiming = timingDays.length
    ? (timingDays.filter((x) => x <= 20).length >= timingDays.length / 2 ? "월중" : "월말")
    : null;
  const yieldPct = price && d.length ? trailingYield(d, price, today) : info?.yieldTtm ?? null;
  return {
    code: row.itemcode,
    name: row.itemname,
    brand: brand?.brand ?? row.itemname.split(" ")[0],
    manager: brand?.manager ?? info?.manager ?? "",
    category,
    safe,
    listed: hist?.firstTrade ? fmtDate(hist.firstTrade) : null,
    price: price || null,
    high52: r52?.high ?? null,
    low52: r52?.low ?? null,
    yieldPct: yieldPct === null ? null : round(yieldPct, 2),
    monthly,
    payTiming: payTiming as EtfInfo["payTiming"],
    fee: info?.fee ?? null,
    aum: info?.aum ?? (row.marketSum || null),
    ret1y: r1 ? round(r1.total * 100, 2) : null,
    ret3y: r3 ? round(annualize(r3.total, 3) * 100, 2) : null,
    delisted: false,
  };
}

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;
export const fmtDate = (n: number) => `${Math.floor(n / 10000)}-${String(Math.floor((n % 10000) / 100)).padStart(2, "0")}-${String(n % 100).padStart(2, "0")}`;

// ── 금리(금융감독원) ─────────────────────────────────────────────────
export interface RateItem { kind: "예금" | "적금"; provider: string; name: string; rate: number; baseRate: number | null; termMonths: number | null; joinWay: string | null }

/** finlife depositProductsSearch/savingProductsSearch 응답 → 상품(기간별) 목록과 마지막 페이지 */
export function parseFinlife(json: unknown, kind: "예금" | "적금"): { items: RateItem[]; maxPage: number } {
  const result = (json as { result?: Record<string, unknown> })?.result;
  if (!result) throw new Error("금감원 응답 모양이 달라요.");
  if (String(result.err_cd ?? "000") !== "000") throw new Error(`금감원 오류 ${String(result.err_cd)}: ${String(result.err_msg ?? "")}`);
  const base = new Map<string, Record<string, unknown>>();
  for (const b of (result.baseList as Record<string, unknown>[]) ?? []) base.set(String(b.fin_prdt_cd), b);
  const items: RateItem[] = [];
  for (const o of (result.optionList as Record<string, unknown>[]) ?? []) {
    const b = base.get(String(o.fin_prdt_cd));
    const rate = Number(o.intr_rate2 ?? o.intr_rate);
    if (!b || !Number.isFinite(rate) || rate <= 0) continue;
    items.push({
      kind, provider: String(b.kor_co_nm ?? "").trim(), name: String(b.fin_prdt_nm ?? "").trim(), rate,
      baseRate: o.intr_rate === null || o.intr_rate === undefined ? null : Number(o.intr_rate),
      termMonths: Number(o.save_trm) || null, joinWay: b.join_way ? String(b.join_way) : null,
    });
  }
  return { items, maxPage: Number(result.max_page_no) || 1 };
}

/** 은행(회사)별 가장 높은 금리 한 개씩, 금리 높은 순 상위 n개 */
export function topByProvider(items: RateItem[], n = 10): RateItem[] {
  const best = new Map<string, RateItem>();
  for (const it of items) {
    const key = `${it.kind}:${it.provider}`;
    if (!best.has(key) || best.get(key)!.rate < it.rate) best.set(key, it);
  }
  const byKind = (k: RateItem["kind"]) => [...best.values()].filter((x) => x.kind === k).sort((a, b) => b.rate - a.rate).slice(0, n);
  return [...byKind("예금"), ...byKind("적금")];
}

// ── 공공데이터포털(금융위원회 증권상품시세정보, 키가 있을 때 순자산총액 보완) ─────────
/** getETFPriceInfo 응답 → {코드: 순자산총액(억 원)} */
export function parseDataGoKrEtf(json: unknown): Map<string, number> {
  const items = (json as { response?: { body?: { items?: { item?: Record<string, unknown>[] | Record<string, unknown> } } } })
    ?.response?.body?.items?.item;
  const list = Array.isArray(items) ? items : items ? [items] : [];
  const out = new Map<string, number>();
  for (const it of list) {
    const code = String(it.srtnCd ?? "").replace(/^A/, "");
    const total = Number(it.nPptTotAmt); // 순자산총액(원)
    if (code && Number.isFinite(total) && total > 0) out.set(code, Math.round(total / 1e8));
  }
  return out;
}
