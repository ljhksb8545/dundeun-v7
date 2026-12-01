// 포트폴리오 제안 3가지 + 교체 비교(줄일 것/늘릴 것, 교체 후보 3개, 나눠 사기). 모두 "후보"·참고 정보.
import { useMemo, useState } from "react";
import { man, pct, pctOf, won, wonLabel } from "../../app/format";
import { IconBack, IconChevron } from "../../app/icons";
import { go } from "../../app/router";
import { useApp } from "../../app/store";
import { useModel, type Model } from "../../app/useModel";
import { Badge, Card, Disclaimer, MixBar, MoneyInput } from "../../components/ui";
import { saveProfile } from "../../data/repo";
import { afterTaxIncome, monthsUntil, type AccountProjection } from "../../domain/income";
import { currentMix, mixChanges, replacementCandidates, retireShareOf, splitPlan, SPLIT_RULES, suggest, type Mix, type MixStats, type Suggestion } from "../../domain/portfolio";
import { ASSET_TYPE_LABEL, RETIRE_TYPES } from "../../domain/types";

/** 이 비중으로 바꿨다면 퇴직 직후 세후 월 수령액(같은 세금 규칙) */
export function netMonthlyWithMix(model: Model, stats: MixStats, now = new Date()): number {
  const months = monthsUntil(now, model.data.profile.retireYm);
  const projections: AccountProjection[] = model.projections.map((p) => {
    const value = p.valueNow * Math.pow(1 + stats.plannedReturn, months / 12);
    return { ...p, valueAtRetire: value, annualDist: value * stats.yield, yield: stats.yield, returnRate: stats.plannedReturn };
  });
  return afterTaxIncome(model.data, projections, "before").netMonthly;
}

export function useSuggestions(model: Model | null): Suggestion[] | null {
  return useMemo(() => {
    if (!model || !model.data.profile.lossTolerance || !model.summary.total) return null;
    const input = { total: model.summary.total, retireShare: retireShareOf(model.data, model.pos), lossTolerance: model.data.profile.lossTolerance };
    return suggest(input, (_m: Mix, s: MixStats) => netMonthlyWithMix(model, s), model.data.profile.targetMonthly);
  }, [model]);
}

export function SuggestCards() {
  const model = useModel();
  const cards = useSuggestions(model);
  const [tol, setTol] = useState<number | null>(null);
  if (!model) return null;
  const tolerance = model.data.profile.lossTolerance;
  return (
    <Card title="포트폴리오 제안" className="span-2" testId="suggest">
      <MoneyInput id="tolerance" label="최악일 때 견딜 수 있는 손실(원)" value={tol ?? tolerance} onChange={setTol}
        placeholder="예: 80,000,000" hint={`지금 총자산 ${wonLabel(model.summary.total)}. 과거에 가장 크게 떨어졌을 때를 기준으로 비교해요.`} />
      <button type="button" className="btn primary" disabled={tol === null || tol === tolerance} data-testid="save-tolerance"
        onClick={async () => { await saveProfile({ lossTolerance: tol }); setTol(null); }}>저장하고 다시 계산</button>
      {!tolerance && <p className="lead" style={{ marginTop: 12 }}>견딜 수 있는 손실 금액을 넣으면 안정형·중간형·조금 공격형 3가지를 보여 드려요.</p>}
      {cards && (
        <div className="grid-2" style={{ marginTop: 14 }}>
          {cards.map((c) => (
            <div key={c.id} className="card" data-testid={`suggest-${c.id}`} style={{ margin: 0, borderColor: c.bestFit ? "var(--brand)" : undefined, borderWidth: c.bestFit ? 2 : 1 }}>
              <div className="row"><h2 style={{ margin: 0 }}>{c.label}</h2>
                <span>{c.bestFit && <Badge tone="good">가장 맞음</Badge>} {c.overLimit && <Badge tone="warn">한도 초과</Badge>}</span>
              </div>
              {!c.mix || !c.stats ? <p className="lead">견딜 손실 안에서 맞는 조합이 없어요. 금액을 조금 늘려 보세요.</p> : (
                <>
                  <div style={{ margin: "10px 0" }}><MixBar parts={c.mix} /></div>
                  <p style={{ margin: "4px 0" }}>실제 수익(과거) 연 {pct(c.stats.rangeLow)}~{pct(c.stats.rangeHigh)}</p>
                  <p style={{ margin: "4px 0" }} className={c.overLimit ? "warn-text" : undefined}>최악일 때 손실 {pct(Math.abs(c.stats.mdd), 0)} · {wonLabel(c.worstLoss ?? 0)}</p>
                  <p style={{ margin: "4px 0", fontWeight: 700 }}>예상 세후 월 {man(netMonthlyWithMix(model, c.stats))}</p>
                  <button type="button" className="btn link" onClick={() => go(`explore/replace/${c.id}`)} data-testid={`compare-${c.id}`}>지금과 비교하기 <IconChevron size={18} /></button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      <Disclaimer />
    </Card>
  );
}

export function ReplaceCompare({ profileId }: { profileId?: string }) {
  const model = useModel();
  const etfs = useApp((s) => s.market.etfs);
  const cards = useSuggestions(model);
  if (!model) return null;
  const card = cards?.find((c) => c.id === profileId) ?? cards?.find((c) => c.bestFit) ?? null;
  const now = currentMix(model.pos);
  const changes = card?.mix ? mixChanges(now, card.mix, model.summary.total) : [];
  const moveAmount = changes.filter((c) => c.amount > 0).reduce((s, c) => s + c.amount, 0);
  const plan = moveAmount > 0 ? splitPlan(moveAmount, model.summary.total, new Date()) : [];
  // 줄일 종목: 원금 감소 종목 먼저, 그다음 줄여야 하는 유형의 큰 종목
  const shrinkTypes = new Set(changes.filter((c) => c.amount < 0).map((c) => c.type));
  const growType = changes.filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount)[0]?.type;
  const reduce = model.pos
    .filter((p) => p.code && (p.eroding || shrinkTypes.has(p.type as never)))
    .sort((a, b) => Number(b.eroding) - Number(a.eroding) || b.value - a.value)
    .slice(0, 5);
  return (
    <section data-screen="explore" data-sub="replace">
      <button type="button" className="btn link" onClick={() => go("explore")}><IconBack size={18} /> 찾아보기</button>
      <Card title={card ? `지금 ↔ ${card.label}` : "교체 비교"} testId="replace">
        {!card && <p className="lead">먼저 포트폴리오 제안에서 견딜 수 있는 손실 금액을 넣어 주세요. 원금 감소 종목의 후보만 아래에 보여 드려요.</p>}
        <p className="small muted">지금</p><MixBar parts={now} />
        {card?.mix && <><p className="small muted" style={{ marginTop: 10 }}>{card.label}</p><MixBar parts={card.mix} /></>}
        {changes.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="simple">
              <thead><tr><th>유형</th><th>지금</th><th>바꾼 뒤</th><th>줄일 것 / 늘릴 것</th></tr></thead>
              <tbody>{changes.map((c) => (
                <tr key={c.type}><td>{ASSET_TYPE_LABEL[c.type]}</td><td>{pct(c.from, 0)}</td><td>{pct(c.to, 0)}</td>
                  <td className={c.amount < 0 ? "warn-text" : "good-text"}>{c.amount < 0 ? "줄일 것" : "늘릴 것"} {man(Math.abs(c.amount))}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
      {reduce.map((p) => {
        const account = model.data.accounts.find((a) => a.id === p.accountId)!;
        const targetType = p.eroding ? p.type : growType ?? p.type;
        const needSafe = RETIRE_TYPES.includes(account.type) && (p.safe || targetType === "bond");
        const cands = replacementCandidates(etfs, targetType === "cash" ? "bond" : targetType, account.type, needSafe, [p.code!]);
        return (
          <Card key={p.key} title={<span>{p.name} {p.eroding && <Badge tone="warn">원금 감소</Badge>}</span>} testId="replace-item">
            <p className="small muted">{account.name} · {wonLabel(p.value)} · 분배율 {pctOf(p.yield * 100)} / 실제 수익 1년 {pctOf(p.ret1y)}</p>
            <p className="small">같은 계좌에 넣을 수 있는 {ASSET_TYPE_LABEL[targetType]} 후보(실제 수익이 높은 순):</p>
            {cands.length === 0 ? <p className="lead">조건에 맞는 후보가 없어요.</p> : (
              <div className="table-wrap"><table className="simple">
                <thead><tr><th>후보</th><th>실제 수익 1년</th><th>3년(연)</th><th>총보수</th><th>순자산</th><th>분배</th></tr></thead>
                <tbody>{cands.map((e) => (
                  <tr key={e.code}><td><button type="button" className="btn link" style={{ minHeight: 0 }} onClick={() => go(`explore/etf/${e.code}`)}>{e.name}</button></td>
                    <td>{pctOf(e.ret1y)}</td><td>{pctOf(e.ret3y)}</td><td>{e.fee !== null ? `${e.fee}%` : "-"}</td><td>{e.aum ? `${e.aum.toLocaleString("ko-KR")}억` : "-"}</td>
                    <td>{e.monthly ? `월${e.payTiming ? `(${e.payTiming})` : ""}` : e.yieldPct ? "분기 등" : "없음"}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </Card>
        );
      })}
      {plan.length > 0 && (
        <Card title="나눠 사기 계획" testId="split-plan">
          <p className="lead">바꾸는 금액 {man(moveAmount)}을 {plan.length}개월로 나눠 넣는 예시예요.</p>
          <ul className="list">{plan.map((s) => <li key={s.month} className="row"><span>{s.month.replace("-", "년 ")}월</span><span>{won(s.amount)}</span></li>)}</ul>
          <p className="small muted">규칙: {SPLIT_RULES.join(" / ")}</p>
        </Card>
      )}
      <Disclaimer />
    </section>
  );
}
