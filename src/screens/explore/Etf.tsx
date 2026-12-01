// ETF 찾기(자동완성 + 거르기)와 ETF 상세(가격 차트·1년 범위 위치·분배금 이력·실제 수익). "살 만하다/아니다"를 단정하지 않는다.
import { useEffect, useMemo, useState } from "react";
import { pctOf, won, ymdText } from "../../app/format";
import { IconBack, IconChevron } from "../../app/icons";
import { go } from "../../app/router";
import { useApp } from "../../app/store";
import EtfPicker from "../../components/EtfPicker";
import LineChart from "../../components/LineChart";
import { Badge, Card, Disclaimer, Progress } from "../../components/ui";
import { BRANDS } from "../../config/brands";
import { loadHistory, type EtfHistory } from "../../data/market";
import { ETF_CATEGORY_LABEL, type EtfCategory, type EtfInfo } from "../../domain/etf";
import { rangeLabel } from "../../domain/portfolio";
import { fromYmd, range52, ymd } from "../../domain/returns";

export function EtfFinder() {
  const etfs = useApp((s) => s.market.etfs);
  const [monthly, setMonthly] = useState(false);
  const [timing, setTiming] = useState<"" | "월중" | "월말">("");
  const [brand, setBrand] = useState("");
  const [cat, setCat] = useState<"" | EtfCategory>("");
  const list = useMemo(() => etfs
    .filter((e) => !e.delisted)
    .filter((e) => !monthly || e.monthly)
    .filter((e) => !timing || e.payTiming === timing)
    .filter((e) => !brand || e.brand === brand)
    .filter((e) => !cat || e.category === cat)
    .sort((a, b) => (b.aum ?? 0) - (a.aum ?? 0))
    .slice(0, 50), [etfs, monthly, timing, brand, cat]);
  return (
    <section data-screen="explore" data-sub="find">
      <button type="button" className="btn link" onClick={() => go("explore")}><IconBack size={18} /> 찾아보기</button>
      <Card title="ETF 찾기" testId="etf-find">
        <EtfPicker onPick={(e) => go(`explore/etf/${e.code}`)} />
        <div className="seg" role="group" aria-label="거르기" style={{ flexWrap: "wrap" }}>
          <button type="button" aria-pressed={monthly} onClick={() => setMonthly(!monthly)}>월배당</button>
          <button type="button" aria-pressed={timing === "월중"} onClick={() => setTiming(timing === "월중" ? "" : "월중")}>월중 지급</button>
          <button type="button" aria-pressed={timing === "월말"} onClick={() => setTiming(timing === "월말" ? "" : "월말")}>월말 지급</button>
        </div>
        <div className="row" style={{ gap: 8, marginTop: 10 }}>
          <select aria-label="운용사" className="btn" value={brand} onChange={(e) => setBrand(e.target.value)} style={{ flex: 1 }}>
            <option value="">운용사 전체</option>{BRANDS.map((b) => <option key={b.brand} value={b.brand}>{b.brand} ({b.manager})</option>)}
          </select>
          <select aria-label="유형" className="btn" value={cat} onChange={(e) => setCat(e.target.value as EtfCategory | "")} style={{ flex: 1 }}>
            <option value="">유형 전체</option>{(Object.keys(ETF_CATEGORY_LABEL) as EtfCategory[]).map((c) => <option key={c} value={c}>{ETF_CATEGORY_LABEL[c]}</option>)}
          </select>
        </div>
        <p className="small muted">순자산 큰 순 50개</p>
        <ul className="list">{list.map((e) => <EtfRow key={e.code} e={e} />)}</ul>
      </Card>
    </section>
  );
}

function EtfRow({ e }: { e: EtfInfo }) {
  return (
    <li>
      <button type="button" className="item row" onClick={() => go(`explore/etf/${e.code}`)}>
        <span style={{ minWidth: 0 }}><strong>{e.name}</strong>
          <span className="small muted" style={{ display: "block" }}>{e.code} · {ETF_CATEGORY_LABEL[e.category]}{e.monthly ? ` · 월배당${e.payTiming ? `(${e.payTiming})` : ""}` : ""}</span></span>
        <span className="small" style={{ textAlign: "right", flexShrink: 0 }}>분배율 {pctOf(e.yieldPct)}<br />실제 수익 {pctOf(e.ret1y)}</span>
      </button>
    </li>
  );
}

type Span = "1y" | "3y" | "all";

export function EtfDetail({ code }: { code: string }) {
  const etf = useApp((s) => s.etfMap.get(code));
  const dataDate = useApp((s) => s.market.meta?.dataDate ?? null);
  const [hist, setHist] = useState<EtfHistory | null | undefined>(undefined);
  const [span, setSpan] = useState<Span>("1y");
  useEffect(() => { void loadHistory(code, dataDate).then(setHist); }, [code, dataDate]);
  const today = ymd(new Date());
  const chart = useMemo(() => {
    if (!hist) return { xs: [], ys: [] };
    const from = span === "1y" ? today - 10000 : span === "3y" ? today - 30000 : 0;
    const p = hist.p.filter(([d]) => d >= from);
    return { xs: p.map(([d]) => fromYmd(d).getTime() / 1000), ys: p.map(([, c]) => c) };
  }, [hist, span, today]);
  if (!etf) return (
    <section data-screen="explore" data-sub="etf">
      <button type="button" className="btn link" onClick={() => history.back()}><IconBack size={18} /> 뒤로</button>
      <Card><p className="lead">이 종목({code}) 자료를 찾지 못했어요. 시장 자료를 아직 못 받았거나 목록에 없는 종목이에요.</p></Card>
    </section>
  );
  const r52 = hist ? range52(hist.p, today) : null;
  const divs = hist ? [...hist.d].reverse().slice(0, 12) : [];
  return (
    <section data-screen="explore" data-sub="etf" className="grid-2">
      <div className="span-2"><button type="button" className="btn link" onClick={() => history.back()}><IconBack size={18} /> 뒤로</button></div>
      <Card className="span-2" testId="etf-detail" title={etf.name}>
        <p className="small muted">{etf.code} · {etf.manager || etf.brand} · {ETF_CATEGORY_LABEL[etf.category]}{etf.safe ? " · 퇴직연금 안전자산 후보(분류 확인)" : ""}{etf.listed ? ` · 상장 ${etf.listed}` : ""}</p>
        {etf.delisted && <p className="banner warn">상장폐지된 종목이에요.</p>}
        <p className="big-number" style={{ fontSize: 32 }}>{won(etf.price)}</p>
        <div className="seg" role="group" aria-label="기간">
          {(["1y", "3y", "all"] as Span[]).map((s) => <button key={s} type="button" aria-pressed={span === s} onClick={() => setSpan(s)}>{s === "1y" ? "1년" : s === "3y" ? "3년" : "전체"}</button>)}
        </div>
        {hist === undefined ? <p className="muted">가격을 불러오는 중이에요…</p> : <LineChart xs={chart.xs} ys={chart.ys} height={200} label={`${etf.name} 가격`} format={(v) => Math.round(v).toLocaleString("ko-KR")} />}
      </Card>
      <Card title="지금 가격은 1년 범위 어디쯤?" testId="range52">
        {r52 ? (
          <>
            <Progress ratio={r52.position / 100} label="1년 범위 위치" />
            <div className="row small muted" style={{ marginTop: 6 }}><span>최저 {won(r52.low)}</span><span>최고 {won(r52.high)}</span></div>
            <p>{rangeLabel(r52.position)}</p>
          </>
        ) : <p className="lead">1년 가격 자료가 부족해요.</p>}
      </Card>
      <Card title="한눈에">
        <table className="simple"><tbody>
          <tr><td>실제 수익 1년(분배금 재투자)</td><td>{pctOf(etf.ret1y)}</td></tr>
          <tr><td>실제 수익 3년(연평균)</td><td>{pctOf(etf.ret3y)}</td></tr>
          <tr><td>최근 1년 분배율</td><td>{pctOf(etf.yieldPct)}</td></tr>
          <tr><td>분배</td><td>{etf.monthly ? `월배당${etf.payTiming ? `(${etf.payTiming})` : ""}` : etf.yieldPct ? "월배당 아님" : "없음"}</td></tr>
          <tr><td>총보수</td><td>{etf.fee !== null ? `연 ${etf.fee}%` : "-"}</td></tr>
          <tr><td>순자산</td><td>{etf.aum ? `${etf.aum.toLocaleString("ko-KR")}억 원` : "-"}</td></tr>
        </tbody></table>
        {etf.ret1y !== null && etf.yieldPct !== null && (etf.ret1y < 0 || etf.yieldPct - etf.ret1y >= 3) && (
          <p className="banner warn small" style={{ marginTop: 10 }}>실제 수익이 분배율보다 낮아요. 분배금 일부가 원금에서 나가고 있을 수 있어요.</p>
        )}
      </Card>
      <Card title="분배금 이력" className="span-2" testId="dist-history">
        {divs.length === 0 ? <p className="lead">분배금 기록이 없어요.</p> : (
          <div className="table-wrap"><table className="simple">
            <thead><tr><th>기준일(배당락)</th><th>주당 금액</th><th>그때 가격 대비</th></tr></thead>
            <tbody>{divs.map(([d, a]) => {
              const price = hist!.p.filter(([x]) => x <= d).at(-1)?.[1];
              return <tr key={d}><td>{ymdText(d)}</td><td>{won(a)}</td><td>{price ? `${((a / price) * 100).toFixed(2)}%` : "-"}</td></tr>;
            })}</tbody>
          </table></div>
        )}
        <p className="small muted">기준일은 분배금을 받을 사람이 정해지는 날이고, 실제 지급은 보통 2~3 영업일 뒤예요.</p>
        <Disclaimer />
      </Card>
      <div className="span-2"><button type="button" className="btn link" onClick={() => go("explore/find")}>다른 ETF 찾기 <IconChevron size={18} /></button>{etf.monthly && <Badge>월배당</Badge>}</div>
    </section>
  );
}
