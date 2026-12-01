// S4: 수집 스크립트(응답 목) · 앱 캐시·오프라인 · 실제 수익 계산
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { classify, cleanDividends, downsample, parseEok, parseFinlife, parseNaverInfo, parseNaverList, parseYahooChart, parseDataGoKrEtf, summarize, topByProvider } from "../../scripts/collect/build";
import { runCollect, type FetchJson } from "../../scripts/collect/run";
import { asOfLabel, loadHistory, loadMarket, setMarketDb } from "../../src/data/market";
import { annualize, erodesPrincipal, range52, totalReturn, trailingYield, type Point } from "../../src/domain/returns";

const day = (y: number, m: number, d: number) => y * 10000 + m * 100 + d;
const sec = (ymd: number) => Date.UTC(Math.floor(ymd / 10000), Math.floor((ymd % 10000) / 100) - 1, ymd % 100) / 1000 - 9 * 3600 + 6 * 3600;

/** 2년치 평일 가격(매일 같은 값)과 매달 분배금이 있는 가짜 Yahoo 응답 */
function yahoo(price: (i: number) => number, divEvery = 0, divAmount = 0) {
  const ts: number[] = [], close: number[] = [];
  const divs: Record<string, { amount: number; date: number }> = {};
  let i = 0;
  for (let t = new Date(Date.UTC(2024, 10, 1)); t <= new Date(Date.UTC(2026, 11, 1)); t.setUTCDate(t.getUTCDate() + 1)) {
    if (t.getUTCDay() === 0 || t.getUTCDay() === 6) continue;
    const ymd = t.getUTCFullYear() * 10000 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate();
    ts.push(sec(ymd)); close.push(price(i));
    if (divEvery && t.getUTCDate() >= 25 && t.getUTCDate() <= 27 && !divs[String(t.getUTCFullYear() * 100 + t.getUTCMonth())]) {
      divs[String(t.getUTCFullYear() * 100 + t.getUTCMonth())] = { amount: divAmount, date: sec(ymd) };
    }
    i++;
  }
  return { chart: { result: [{ meta: { firstTradeDate: sec(day(2024, 11, 1)) }, timestamp: ts, indicators: { quote: [{ close }] }, events: { dividends: divs } }] } };
}

describe("실제 수익 계산", () => {
  const prices: Point[] = [[day(2025, 1, 2), 10000], [day(2025, 6, 2), 9500], [day(2026, 1, 2), 9000]];
  const divs: Point[] = [[day(2025, 6, 2), 950]];
  it("분배금 재투자 실제 수익과 가격 수익", () => {
    const r = totalReturn(prices, divs, day(2025, 1, 1), day(2026, 1, 2))!;
    // 6월에 950원(9500원 가격)을 다시 사면 주식 1.1주 → 1.1 × 9000 / 10000 - 1 = -1%
    expect(r.total).toBeCloseTo(-0.01, 6);
    expect(r.price).toBeCloseTo(-0.1, 6);
    expect(r.distribution).toBeCloseTo(0.095, 6);
  });
  it("자료가 기간을 덮지 못하면 null", () => expect(totalReturn(prices, divs, day(2023, 1, 1), day(2026, 1, 2))).toBeNull());
  it("연평균·1년 분배율·원금 감소·1년 범위", () => {
    expect(annualize(0.331, 3)).toBeCloseTo(0.1, 2);
    expect(trailingYield([[day(2026, 3, 1), 100], [day(2025, 1, 1), 999]], 1000, day(2026, 12, 1))).toBe(10);
    expect(erodesPrincipal(-1, 12)).toBe(true);
    expect(erodesPrincipal(5, 12)).toBe(true);
    expect(erodesPrincipal(11, 12)).toBe(false);
    expect(erodesPrincipal(null, 12)).toBe(false);
    expect(erodesPrincipal(-3, 0.6)).toBe(false); // 분배가 거의 없는 성장형의 가격 하락은 원금 감소가 아니다
    expect(erodesPrincipal(-0.7, 16)).toBe(true);
    const series: Point[] = Array.from({ length: 30 }, (_, i) => [day(2026, 11, 1) + i, 100 + i] as Point);
    expect(range52(series, day(2026, 11, 30))).toMatchObject({ high: 129, low: 100 });
  });
});

describe("수집 원자료 읽기", () => {
  it("네이버 목록·요약, 조/억 단위", () => {
    expect(parseNaverList({ result: { etfItemList: [{ itemcode: "0008S0", itemname: "TIGER x", etfTabCode: 4, nowVal: 9600, nav: 1, marketSum: 3115 }] } })).toHaveLength(1);
    expect(() => parseNaverList({})).toThrow();
    expect(parseEok("4조 6,321억")).toBe(46321);
    expect(parseEok("3,115억")).toBe(3115);
    expect(parseNaverInfo({ etfKeyIndicator: { issuerName: "미래에셋자산운용", totalFee: 0.25, totalNav: "3,141억", dividendYieldTtm: 12.29 } }))
      .toEqual({ manager: "미래에셋자산운용", fee: 0.25, aum: 3141, yieldTtm: 12.29 });
  });
  it("Yahoo: 한국 날짜, 0·빈 값 빼기, 분배금, 첫 거래일", () => {
    const h = parseYahooChart(yahoo((i) => (i === 3 ? 0 : 10000), 1, 50));
    expect(h.p[0][0]).toBe(day(2024, 11, 1));
    expect(h.p.every(([, c]) => c > 0)).toBe(true);
    expect(h.d.length).toBeGreaterThan(20);
    expect(h.firstTrade).toBe(day(2024, 11, 1));
  });
  it("유형 정하기", () => {
    expect(classify("TIGER 미국배당다우존스")).toEqual({ category: "divgrowth", safe: false });
    expect(classify("KODEX 테슬라커버드콜채권혼합액티브")).toEqual({ category: "cc", safe: true });
    expect(classify("TIGER KOFR금리액티브(합성)")).toEqual({ category: "parking", safe: true });
    expect(classify("ACE 미국30년국채액티브(H)")).toEqual({ category: "bond", safe: true });
    expect(classify("TIGER 리츠부동산인프라")).toEqual({ category: "reit", safe: false });
    expect(classify("KODEX 레버리지")).toEqual({ category: "growth", safe: false });
  });
  it("말이 안 되는 분배금(그날 가격의 20% 초과)은 버린다", () => {
    const r = cleanDividends({ p: [[day(2026, 4, 28), 18475], [day(2026, 4, 29), 18400]], d: [[day(2026, 4, 29), 287320.78], [day(2026, 4, 29) + 1, 30]], firstTrade: null });
    expect(r.hist.d).toEqual([[day(2026, 4, 29) + 1, 30]]);
    expect(r.dropped).toHaveLength(1);
  });
  it("오래된 가격은 주마다 하나로 줄인다", () => {
    const p: Point[] = [];
    for (let t = new Date(2020, 0, 1); t <= new Date(2026, 11, 1); t.setDate(t.getDate() + 1)) {
      if (t.getDay() !== 0 && t.getDay() !== 6) p.push([t.getFullYear() * 10000 + (t.getMonth() + 1) * 100 + t.getDate(), 1]);
    }
    const out = downsample(p, day(2026, 12, 1));
    const old = out.filter(([d]) => d < day(2023, 12, 1));
    expect(old.length).toBeLessThan(220);
    expect(old[0]).toEqual(p[0]);
    expect(out.filter(([d]) => d >= day(2023, 12, 1)).length).toBe(p.filter(([d]) => d >= day(2023, 12, 1)).length);
  });
  it("금감원 금리: 회사별 최고, 상위 10, 오류 코드", () => {
    const json = { result: { err_cd: "000", max_page_no: 1,
      baseList: [{ fin_prdt_cd: "A", kor_co_nm: "가은행", fin_prdt_nm: "가 정기예금" }, { fin_prdt_cd: "B", kor_co_nm: "가은행", fin_prdt_nm: "가 특판" }, { fin_prdt_cd: "C", kor_co_nm: "나은행", fin_prdt_nm: "나 예금" }],
      optionList: [{ fin_prdt_cd: "A", save_trm: "12", intr_rate: 3.0, intr_rate2: 3.2 }, { fin_prdt_cd: "B", save_trm: "12", intr_rate: 3.1, intr_rate2: 3.6 }, { fin_prdt_cd: "C", save_trm: "6", intr_rate: 2.9, intr_rate2: null }] } };
    const { items } = parseFinlife(json, "예금");
    expect(items).toHaveLength(3);
    expect(topByProvider(items).map((x) => [x.provider, x.rate])).toEqual([["가은행", 3.6], ["나은행", 2.9]]);
    expect(() => parseFinlife({ result: { err_cd: "010", err_msg: "미등록 인증키" } }, "예금")).toThrow("010");
  });
  it("공공데이터포털 순자산총액(원 → 억 원)", () => {
    expect(parseDataGoKrEtf({ response: { body: { items: { item: [{ srtnCd: "069500", nPptTotAmt: "21233300000000" }] } } } }).get("069500")).toBe(212333);
  });
});

describe("수집 실행(응답 목)", () => {
  const list = { result: { etfItemList: [
    { itemcode: "458730", itemname: "TIGER 미국배당다우존스", etfTabCode: 4, nowVal: 15000, nav: 15000, marketSum: 46321 },
    { itemcode: "0008S0", itemname: "TIGER 미국배당다우존스타겟데일리커버드콜", etfTabCode: 4, nowVal: 9600, nav: 9600, marketSum: 3115 },
    { itemcode: "BAD001", itemname: "실패 ETF", etfTabCode: 1, nowVal: 1000, nav: 1000, marketSum: 1 },
  ] } };
  function fakeFetch(): { fetch: FetchJson; urls: string[] } {
    const urls: string[] = [];
    const fetch: FetchJson = async (url) => {
      urls.push(url);
      if (url.includes("etfItemList")) return list;
      if (url.includes("BAD001")) throw new Error(`HTTP 404 ${url}`);
      if (url.includes("yahoo")) return url.includes("0008S0") ? yahoo((i) => 10000 - i * 2, 1, 100) : yahoo((i) => 10000 + i * 5, 1, 30);
      if (url.includes("integration")) return { etfKeyIndicator: { issuerName: "미래에셋자산운용", totalFee: 0.25, totalNav: "3,141억" } };
      if (url.includes("finlife")) return { result: { err_cd: "000", max_page_no: 1, baseList: [{ fin_prdt_cd: "A", kor_co_nm: "가은행", fin_prdt_nm: "예금" }], optionList: [{ fin_prdt_cd: "A", save_trm: "12", intr_rate: 3, intr_rate2: 3.3 }] } };
      if (url.includes("etf_list.json")) return { items: [{ code: "111111", name: "어제 있던 ETF", delisted: false }] };
      throw new Error(`모르는 주소 ${url}`);
    };
    return { fetch, urls };
  }

  it("키가 없으면 그 부분만 건너뛰고 '키 없음'(실패로 끝내지 않음)", async () => {
    const out = mkdtempSync(join(tmpdir(), "collect-"));
    const { fetch, urls } = fakeFetch();
    const meta = await runCollect({ out, fetchJson: fetch, env: {}, today: new Date(2026, 11, 1), gapMs: 0, siteUrl: "https://x.github.io/app" });
    expect(meta.keys).toEqual({ FSS_KEY: "키 없음", DATA_GO_KR_KEY: "키 없음" });
    expect(urls.some((u) => u.includes("finlife"))).toBe(false);
    expect(JSON.parse(readFileSync(join(out, "rates.json"), "utf8")).status).toBe("키 없음");
    const etfs = JSON.parse(readFileSync(join(out, "etf_list.json"), "utf8")).items;
    expect(etfs.map((e: { code: string }) => e.code).sort()).toEqual(["0008S0", "111111", "458730", "BAD001"]);
    expect(etfs.find((e: { code: string }) => e.code === "111111").delisted).toBe(true); // 어제 있었는데 오늘 없음
    const cc = etfs.find((e: { code: string }) => e.code === "0008S0");
    expect(cc).toMatchObject({ category: "cc", monthly: true, fee: 0.25, aum: 3141, listed: "2024-11-01" });
    expect(cc.ret1y).toBeLessThan(cc.yieldPct); // 가격이 빠지는 커버드콜: 실제 수익 < 분배율
    expect(existsSync(join(out, "etf", "458730.json"))).toBe(true);
    expect(existsSync(join(out, "etf", "BAD001.json"))).toBe(false);
    expect(meta.failures.filter((f) => f.code === "BAD001").map((f) => f.step)).toEqual(["가격·분배금(Yahoo)", "총보수·순자산(네이버)"]);
  });

  it("키가 있으면 받고, 오류 글에 키 값을 남기지 않는다", async () => {
    const out = mkdtempSync(join(tmpdir(), "collect-"));
    const { fetch } = fakeFetch();
    const failing: FetchJson = async (url, o) => {
      if (url.includes("data.go.kr")) throw new Error(`HTTP 401 ${url}`);
      return fetch(url, o);
    };
    const meta = await runCollect({ out, fetchJson: failing, env: { FSS_KEY: "fsssecret123", DATA_GO_KR_KEY: "goSECRET/456" }, today: new Date(2026, 11, 1), gapMs: 0 });
    expect(meta.keys).toEqual({ FSS_KEY: "있음", DATA_GO_KR_KEY: "있음" });
    expect(meta.counts.rates).toBe(2); // 예금 1 + 적금 1
    const text = readFileSync(join(out, "meta.json"), "utf8");
    expect(text).not.toContain("fsssecret123");
    expect(text).not.toContain("goSECRET");
    expect(meta.failures.some((f) => f.step === "공공데이터포털")).toBe(true);
  });

  it("요약 한 줄(분배 없음·자료 없음)", () => {
    const row = { itemcode: "999999", itemname: "KODEX 200", etfTabCode: 1, nowVal: 30000, nav: 0, marketSum: 10 };
    expect(summarize(row, null, null, day(2026, 12, 1))).toMatchObject({ price: 30000, ret1y: null, yieldPct: null, aum: 10, manager: "삼성자산운용" });
  });
});

describe("앱: 시장 데이터 캐시·오프라인", () => {
  const meta = (t: string) => ({ updatedAt: t, dataDate: 20261201, counts: { etfs: 1, history: 1, rates: 0 }, sources: [], failures: [], keys: {} });
  const etf = { code: "458730", name: "TIGER 미국배당다우존스" };

  it("처음엔 받고, 같은 meta면 목록을 다시 받지 않고, 인터넷이 없으면 마지막 값", async () => {
    setMarketDb(`m-${Math.random()}`);
    const calls: string[] = [];
    const online = async (url: string) => {
      calls.push(url);
      if (url.endsWith("meta.json")) return meta("2026-12-01T09:30:00Z");
      if (url.endsWith("etf_list.json")) return { items: [etf] };
      if (url.endsWith("rates.json")) return { updatedAt: "x", status: "키 없음", items: [] };
      throw new Error("404");
    };
    const first = await loadMarket(online, "./data/");
    expect(first).toMatchObject({ offline: false, etfs: [etf] });
    calls.length = 0;
    await loadMarket(online, "./data/");
    expect(calls).toEqual(["./data/meta.json"]);
    const off = await loadMarket(async () => { throw new Error("offline"); }, "./data/");
    expect(off).toMatchObject({ offline: true, etfs: [etf], asOf: "2026-12-01T09:30:00Z" });
    expect(asOfLabel(off.asOf)).toBe("12월 1일 기준");
  });

  it("종목 이력: 오늘 받은 것은 캐시, 못 받으면 마지막 캐시", async () => {
    setMarketDb(`h-${Math.random()}`);
    let n = 0;
    const f = async () => { n++; return { code: "458730", p: [[20261201, 1]], d: [] }; };
    await loadHistory("458730", 20261201, f);
    await loadHistory("458730", 20261201, f);
    expect(n).toBe(1);
    const stale = await loadHistory("458730", 20261202, async () => { throw new Error("offline"); });
    expect(stale?.p).toEqual([[20261201, 1]]);
  });
});
