// ③ 찾아보기: 포트폴리오 제안(맨 위) · 교체 비교 · ETF 찾기/상세 · 금리 비교 · 연금 받는 계획.
import { IconChevron } from "../app/icons";
import { go } from "../app/router";
import { useApp } from "../app/store";
import { useModel } from "../app/useModel";
import { Card } from "../components/ui";
import { EmptyStart } from "./Goal";
import { EtfDetail, EtfFinder } from "./explore/Etf";
import { PayoutPlanView, RatesCompare } from "./explore/RatesPlan";
import { ReplaceCompare, SuggestCards } from "./explore/Suggest";

export default function Explore({ parts }: { parts: string[] }) {
  const model = useModel();
  const rates = useApp((s) => s.market.rates);
  const [view, arg] = parts;
  if (view === "etf" && arg) return <EtfDetail code={arg} />;
  if (view === "find") return <EtfFinder />;
  if (view === "replace") return <ReplaceCompare profileId={arg} />;
  if (view === "rates") return <RatesCompare />;
  if (view === "plan") return <PayoutPlanView />;
  if (!model) return <p className="muted">불러오는 중이에요…</p>;
  return (
    <section data-screen="explore" className="grid-2">
      {model.empty ? <div className="span-2"><EmptyStart /></div> : <SuggestCards />}
      <Card title="ETF 찾기">
        <p className="lead">이름·코드·운용사(코덱스, 타이거…)로 찾고 월배당·지급 시기·유형으로 거를 수 있어요.</p>
        <button type="button" className="btn link" onClick={() => go("explore/find")} data-testid="go-find">ETF 찾기 <IconChevron size={18} /></button>
      </Card>
      <Card title="금리 비교">
        <p className="lead">{rates?.items.length ? `은행 예금 최고 연 ${Math.max(...rates.items.map((r) => r.rate))}%` : "예금·적금과 이율보증형 금리를 같이 비교해요."}</p>
        <button type="button" className="btn link" onClick={() => go("explore/rates")} data-testid="go-rates">금리 비교 <IconChevron size={18} /></button>
      </Card>
      {!model.empty && (
        <Card title="연금 받는 계획" className="span-2">
          <p className="lead">2031년부터 국민연금 시작 뒤까지, 계좌별로 언제 얼마를 받고 세금이 얼마인지 보여 드려요.</p>
          <button type="button" className="btn link" onClick={() => go("explore/plan")}>연금 받는 계획 <IconChevron size={18} /></button>
        </Card>
      )}
      {!model.empty && (
        <Card title="교체 비교" className="span-2">
          <p className="lead">원금이 줄어드는 종목과 고른 제안의 차이를 '줄일 것 / 늘릴 것'으로 보여 드려요.</p>
          <button type="button" className="btn link" onClick={() => go("explore/replace")} data-testid="go-replace">교체 비교 <IconChevron size={18} /></button>
        </Card>
      )}
    </section>
  );
}
