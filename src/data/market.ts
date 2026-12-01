// 시장 데이터(매일 만든 JSON) 받기·캐시. 시작할 때 meta.json을 보고 바뀐 것만 받아 IndexedDB에 둔다.
// 인터넷이 없으면 마지막으로 받은 값 + "○월 ○일 기준"을 쓴다.
import Dexie, { type Table } from "dexie";
import type { EtfInfo } from "../domain/etf";
import type { Point } from "../domain/returns";

/** 데이터 주소: 웹은 같은 사이트의 ./data/, 안드로이드 앱은 빌드 때 넣은 GitHub Pages 주소 */
export const DATA_BASE: string = (import.meta.env?.VITE_DATA_URL as string | undefined) || "./data/";

export interface MarketMeta {
  updatedAt: string;
  dataDate: number;
  counts: { etfs: number; history: number; rates: number };
  sources: { name: string; url: string; status: string }[];
  failures: { code: string; step: string; reason: string }[];
  keys: Record<string, string>;
}
export interface RateItem { kind: "예금" | "적금"; provider: string; name: string; rate: number; baseRate: number | null; termMonths: number | null; joinWay: string | null }
export interface RatesFile { updatedAt: string; status: string; items: RateItem[] }
export interface EtfHistory { code: string; p: Point[]; d: Point[] }

export interface MarketState {
  meta: MarketMeta | null;
  etfs: EtfInfo[];
  rates: RatesFile | null;
  offline: boolean;       // 이번에 새로 받지 못하고 저장된 값을 쓰는 중
  asOf: string | null;    // 데이터 기준 시각(ISO)
}

interface KvRow { key: string; value: unknown; savedAt: string }
interface HistoryRow { code: string; value: EtfHistory; dataDate: number }

class MarketDB extends Dexie {
  kv!: Table<KvRow, string>;
  history!: Table<HistoryRow, string>;
  constructor(name = "dundeun-market") {
    super(name);
    this.version(1).stores({ kv: "key", history: "code" });
  }
}

let mdb = new MarketDB();
/** 시험용: 다른 캐시 DB 쓰기 */
export function setMarketDb(name: string): void { mdb = new MarketDB(name); }

export type Fetcher = (url: string) => Promise<unknown>;
const defaultFetch: Fetcher = async (url) => {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

/** 시장 데이터 불러오기: 바뀌었으면 새로 받고, 못 받으면 캐시. 순서: meta → (바뀌었을 때) 목록·금리 */
export async function loadMarket(fetcher: Fetcher = defaultFetch, base = DATA_BASE): Promise<MarketState> {
  const cachedMeta = (await mdb.kv.get("meta"))?.value as MarketMeta | undefined;
  const cachedEtfs = ((await mdb.kv.get("etfs"))?.value as EtfInfo[] | undefined) ?? [];
  const cachedRates = ((await mdb.kv.get("rates"))?.value as RatesFile | undefined) ?? null;
  const now = new Date().toISOString();
  try {
    const meta = (await fetcher(`${base}meta.json`)) as MarketMeta;
    if (!meta?.updatedAt) throw new Error("meta.json 모양이 달라요");
    if (cachedMeta?.updatedAt === meta.updatedAt && cachedEtfs.length) {
      return { meta, etfs: cachedEtfs, rates: cachedRates, offline: false, asOf: meta.updatedAt };
    }
    const list = (await fetcher(`${base}etf_list.json`)) as { items: EtfInfo[] };
    let rates: RatesFile | null = cachedRates;
    try { rates = (await fetcher(`${base}rates.json`)) as RatesFile; } catch { /* 금리는 없어도 된다 */ }
    await mdb.transaction("rw", mdb.kv, async () => {
      await mdb.kv.put({ key: "meta", value: meta, savedAt: now });
      await mdb.kv.put({ key: "etfs", value: list.items, savedAt: now });
      if (rates) await mdb.kv.put({ key: "rates", value: rates, savedAt: now });
    });
    return { meta, etfs: list.items, rates, offline: false, asOf: meta.updatedAt };
  } catch {
    return { meta: cachedMeta ?? null, etfs: cachedEtfs, rates: cachedRates, offline: true, asOf: cachedMeta?.updatedAt ?? null };
  }
}

/** 한 종목의 가격·분배금 이력. 오늘 자료로 받은 적이 있으면 캐시, 못 받으면 마지막 캐시. */
export async function loadHistory(code: string, dataDate: number | null, fetcher: Fetcher = defaultFetch, base = DATA_BASE): Promise<EtfHistory | null> {
  const cached = await mdb.history.get(code);
  if (cached && dataDate !== null && cached.dataDate >= dataDate) return cached.value;
  try {
    const value = (await fetcher(`${base}etf/${code}.json`)) as EtfHistory;
    await mdb.history.put({ code, value, dataDate: dataDate ?? 0 });
    return value;
  } catch {
    return cached?.value ?? null;
  }
}

/** "12월 1일 기준" */
export function asOfLabel(iso: string | null): string {
  if (!iso) return "아직 받은 시장 자료가 없어요";
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 기준`;
}
