// 시장 데이터 수집 실행(GitHub Actions가 매일 18:30 한국 시간에 돌린다).
// 실행: npx tsx scripts/collect/run.ts [--out public/data] [--limit 30]
// 키는 환경변수(GitHub Secrets)에서만 읽는다: FSS_KEY(금감원 금리), DATA_GO_KR_KEY(공공데이터포털 순자산 보완).
// 키가 없으면 그 부분만 건너뛰고 meta.json에 "키 없음"을 적는다. 키 값은 어디에도 출력하지 않는다.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { EtfInfo } from "../../src/domain/etf";
import { ymd } from "../../src/domain/returns";
import {
  cleanDividends, downsample, parseDataGoKrEtf, parseFinlife, parseNaverInfo, parseNaverList, parseYahooChart, summarize, topByProvider,
  type History, type NaverInfo, type RateItem,
} from "./build";

export type FetchJson = (url: string, opts?: { encoding?: "euc-kr" }) => Promise<unknown>;

const UA = { "User-Agent": "Mozilla/5.0 (DundeunPension data bot)" };

/** 기본 fetch(재시도 3번, 429·5xx면 점점 오래 기다림) */
export const httpJson: FetchJson = async (url, opts) => {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20_000) });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = new Uint8Array(await res.arrayBuffer());
      const text = new TextDecoder(opts?.encoding ?? "utf-8").decode(buf);
      return JSON.parse(text);
    } catch (e) {
      last = e;
      await sleep(1000 * (attempt + 1) ** 2);
    }
  }
  throw last;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** 키가 들어간 주소를 기록에 남기지 않도록 오류 글에서 키 값을 지운다. */
const scrub = (msg: string, secrets: string[]) => secrets.filter(Boolean)
  .flatMap((s) => [s, encodeURIComponent(s)])
  .reduce((m, s) => m.split(s).join("***"), msg);

export interface RunOptions {
  out: string;
  fetchJson?: FetchJson;
  today?: Date;
  limit?: number;            // 시험용: 앞에서 n개만
  concurrency?: number;
  gapMs?: number;
  env?: Record<string, string | undefined>;
  siteUrl?: string;          // 어제 결과(폐지 표시용) 받을 주소
}

export interface Meta {
  updatedAt: string;
  dataDate: number;
  version: 1;
  counts: { etfs: number; history: number; rates: number };
  sources: { name: string; url: string; status: string }[];
  failures: { code: string; step: string; reason: string }[];
  keys: { FSS_KEY: "있음" | "키 없음"; DATA_GO_KR_KEY: "있음" | "키 없음" };
}

async function pool<T>(items: T[], n: number, gapMs: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      await work(item);
      if (gapMs) await sleep(gapMs);
    }
  }));
}

export async function runCollect(opts: RunOptions): Promise<Meta> {
  const fetchJson = opts.fetchJson ?? httpJson;
  const env = opts.env ?? process.env;
  const today = ymd(opts.today ?? new Date());
  const fss = env.FSS_KEY?.trim() || "";
  const dataKey = env.DATA_GO_KR_KEY?.trim() || "";
  const secrets = [fss, dataKey];
  const failures: Meta["failures"] = [];
  const fail = (code: string, step: string, e: unknown) =>
    failures.push({ code, step, reason: scrub(e instanceof Error ? e.message : String(e), secrets).slice(0, 200) });
  const sources: Meta["sources"] = [];
  mkdirSync(join(opts.out, "etf"), { recursive: true });

  // 1) ETF 목록(네이버 증권, 인증키 필요 없음)
  const listUrl = "https://finance.naver.com/api/sise/etfItemList.nhn";
  let rows = parseNaverList(await fetchJson(listUrl, { encoding: "euc-kr" }));
  sources.push({ name: "네이버 증권 ETF 목록", url: listUrl, status: `${rows.length}개` });
  if (opts.limit) rows = rows.slice(0, opts.limit);

  // 2) 공공데이터포털 순자산총액(키가 있을 때만)
  let aumOfficial = new Map<string, number>();
  if (dataKey) {
    const url = `https://apis.data.go.kr/1160100/service/GetSecuritiesProductInfoService/getETFPriceInfo?serviceKey=${encodeURIComponent(dataKey)}&resultType=json&numOfRows=2000&pageNo=1`;
    try {
      aumOfficial = parseDataGoKrEtf(await fetchJson(url));
      sources.push({ name: "공공데이터포털 금융위원회 증권상품시세정보", url: "https://www.data.go.kr/data/15094806/openapi.do", status: `${aumOfficial.size}개` });
    } catch (e) { fail("*", "공공데이터포털", e); }
  } else {
    sources.push({ name: "공공데이터포털 금융위원회 증권상품시세정보", url: "https://www.data.go.kr/data/15094806/openapi.do", status: "키 없음" });
  }

  // 3) 종목마다: Yahoo(가격·분배금·첫 거래일) + 네이버 요약(총보수·운용사·순자산)
  const items: EtfInfo[] = [];
  let historyCount = 0;
  await pool(rows, opts.concurrency ?? 4, opts.gapMs ?? 150, async (row) => {
    let hist: History | null = null;
    let info: NaverInfo | null = null;
    try {
      hist = parseYahooChart(await fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${row.itemcode}.KS?range=10y&interval=1d&events=div`));
      const cleaned = cleanDividends(hist);
      hist = cleaned.hist;
      for (const [day, amount] of cleaned.dropped) fail(row.itemcode, "분배금 자료 이상(버림)", `${day} 주당 ${amount}원`);
    } catch (e) { fail(row.itemcode, "가격·분배금(Yahoo)", e); }
    try {
      info = parseNaverInfo(await fetchJson(`https://m.stock.naver.com/api/stock/${row.itemcode}/integration`));
    } catch (e) { fail(row.itemcode, "총보수·순자산(네이버)", e); }
    const etf = summarize(row, hist, info, today);
    if (aumOfficial.has(row.itemcode)) etf.aum = aumOfficial.get(row.itemcode)!;
    items.push(etf);
    if (hist && hist.p.length) {
      historyCount++;
      writeFileSync(join(opts.out, "etf", `${row.itemcode}.json`), JSON.stringify({ code: row.itemcode, p: downsample(hist.p, today), d: hist.d }));
    }
  });
  sources.push({ name: "Yahoo Finance 차트(가격·분배금)", url: "https://query1.finance.yahoo.com/v8/finance/chart/", status: `${historyCount}개` });
  sources.push({ name: "네이버 증권 종목 요약(총보수·순자산)", url: "https://m.stock.naver.com/api/stock/<코드>/integration", status: `${items.length - failures.filter((f) => f.step.startsWith("총보수")).length}개` });

  // 4) 어제 목록에 있었는데 오늘 없는 종목 → 상장폐지로 남긴다(보유 목록 표시용)
  if (opts.siteUrl && !opts.limit) {
    try {
      const prev = (await fetchJson(`${opts.siteUrl.replace(/\/$/, "")}/data/etf_list.json`)) as { items?: EtfInfo[] };
      const now = new Set(items.map((i) => i.code));
      for (const old of prev.items ?? []) if (!now.has(old.code)) items.push({ ...old, delisted: true });
    } catch { /* 첫 실행이면 어제 목록이 없다 */ }
  }
  items.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  writeFileSync(join(opts.out, "etf_list.json"), JSON.stringify({ updatedAt: new Date().toISOString(), dataDate: today, items }));

  // 5) 금리(금감원, 키가 있을 때만)
  let rateItems: RateItem[] = [];
  let rateStatus = "키 없음";
  if (fss) {
    try {
      const all: RateItem[] = [];
      for (const [api, kind] of [["depositProductsSearch", "예금"], ["savingProductsSearch", "적금"]] as const) {
        for (const grp of ["020000", "030300"]) { // 은행, 저축은행
          for (let page = 1, max = 1; page <= max && page <= 20; page++) {
            const r = parseFinlife(await fetchJson(`https://finlife.fss.or.kr/finlifeapi/${api}.json?auth=${fss}&topFinGrpNo=${grp}&pageNo=${page}`), kind);
            all.push(...r.items);
            max = r.maxPage;
          }
        }
      }
      rateItems = topByProvider(all, 10);
      rateStatus = `${rateItems.length}개`;
    } catch (e) { fail("*", "금리(금감원)", e); rateStatus = "실패"; }
  }
  sources.push({ name: "금융감독원 금융상품통합비교공시", url: "https://finlife.fss.or.kr", status: rateStatus });
  writeFileSync(join(opts.out, "rates.json"), JSON.stringify({ updatedAt: new Date().toISOString(), status: fss ? (rateItems.length ? "ok" : "실패") : "키 없음", items: rateItems }));

  const meta: Meta = {
    updatedAt: new Date().toISOString(), dataDate: today, version: 1,
    counts: { etfs: items.length, history: historyCount, rates: rateItems.length },
    sources, failures: failures.slice(0, 300),
    keys: { FSS_KEY: fss ? "있음" : "키 없음", DATA_GO_KR_KEY: dataKey ? "있음" : "키 없음" },
  };
  writeFileSync(join(opts.out, "meta.json"), JSON.stringify(meta, null, 1));
  return meta;
}

// 명령줄에서 실행했을 때
if (process.argv[1] && /run\.ts$/.test(process.argv[1])) {
  const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  runCollect({ out: arg("--out") ?? "public/data", limit: arg("--limit") ? Number(arg("--limit")) : undefined, siteUrl: process.env.SITE_URL })
    .then((m) => {
      console.log(JSON.stringify({ updatedAt: m.updatedAt, counts: m.counts, keys: m.keys, failures: m.failures.length }, null, 1));
    })
    .catch((e) => { console.error("수집 실패:", e instanceof Error ? e.message : e); process.exit(1); });
}
