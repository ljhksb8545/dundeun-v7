// 금리 비교(금감원 예금·적금 + 내가 본 이율보증형 금리)와 연금 받는 계획(연도별 × 계좌별, 세금·한도·건강보험).
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { man, md, pct } from "../../app/format";
import { IconBack } from "../../app/icons";
import { go } from "../../app/router";
import { useApp } from "../../app/store";
import { useModel } from "../../app/useModel";
import { Badge, Card, Disclaimer, MoneyInput } from "../../components/ui";
import { db } from "../../data/db";
import { afterChange, saveProfile } from "../../data/repo";
import { dividendTax } from "../../domain/tax";
import { payoutPlan, withdrawalOrder } from "../../domain/withdrawal";

interface UserRate { name: string; rate: number; months: number | null }

export function RatesCompare() {
  const rates = useApp((s) => s.market.rates);
  const model = useModel();
  const saved = useLiveQuery(() => db().settings.get("userRates"), []);
  const userRates = (saved?.value as UserRate[] | undefined) ?? [];
  const [name, setName] = useState("");
  const [rate, setRate] = useState("");
  const [tryRate, setTryRate] = useState<number | null>(null);
  const safeTotal = model ? model.summary.byType.bond + model.summary.byType.cash : 0;
  const all = [
    ...(rates?.items ?? []).map((r) => ({ key: `${r.kind}:${r.provider}:${r.name}`, kind: r.kind, title: `${r.provider} ${r.name}`, rate: r.rate, months: r.termMonths })),
    ...userRates.map((r, i) => ({ key: `u${i}`, kind: "이율보증형(내가 넣음)", title: r.name, rate: r.rate, months: r.months })),
  ].sort((a, b) => b.rate - a.rate);
  return (
    <section data-screen="explore" data-sub="rates">
      <button type="button" className="btn link" onClick={() => go("explore")}><IconBack size={18} /> 찾아보기</button>
      <Card title="금리 비교" testId="rates">
        {!rates || rates.status === "키 없음" ? (
          <p className="lead">은행 예금·적금 금리는 아직 없어요(금융감독원 인증키를 넣으면 매일 받아요). 증권사에서 본 이율보증형 금리는 아래에 넣어 같이 비교할 수 있어요.</p>
        ) : <p className="small muted">금융감독원 금융상품통합비교공시, 은행별 가장 높은 금리 상위 10개 · {md(rates.updatedAt)} 기준</p>}
        <ul className="list">
          {all.map((r) => (
            <li key={r.key} className="row">
              <span><strong>{r.title}</strong><span className="small muted" style={{ display: "block" }}>{r.kind}{r.months ? ` · ${r.months}개월` : ""}</span></span>
              <span style={{ textAlign: "right" }}>연 {r.rate}%<br /><button type="button" className="btn link" style={{ minHeight: 32 }} onClick={() => setTryRate(r.rate)}>이 금리로 계산</button></span>
            </li>
          ))}
        </ul>
        <details className="fold">
          <summary>이율보증형 금리 넣기</summary>
          <div className="field"><label htmlFor="ur-name">상품 이름</label><input id="ur-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: □□생명 이율보증형 3년" /></div>
          <div className="field"><label htmlFor="ur-rate">연 금리(%)</label><input id="ur-rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></div>
          <button type="button" className="btn primary" disabled={!name || !Number(rate)} onClick={async () => {
            await db().settings.put({ key: "userRates", value: [...userRates, { name, rate: Number(rate), months: null }] });
            afterChange("이율보증형 금리"); setName(""); setRate("");
          }}>넣기</button>
        </details>
        {tryRate !== null && model && (
          <p className="banner info" data-testid="rate-try">
            채권·예금·현금 {man(safeTotal)}을 연 {tryRate}%로 두면 1년 이자 약 {man(safeTotal * tryRate / 100)}, 일반계좌 세금(15.4%) 뒤 월 약 {man((safeTotal * tryRate / 100 - dividendTax(safeTotal * tryRate / 100)) / 12)}이에요.
            (연금계좌 안이면 세금이 더 적어요)
          </p>
        )}
        <p className="small muted">퇴직연금(DC·IRP) 계좌에서는 내 증권사가 판매하는 원리금보장상품만 살 수 있어요. 실제 금리는 증권사 앱에서 확인하세요.</p>
      </Card>
    </section>
  );
}

export function PayoutPlanView() {
  const model = useModel();
  const [birth, setBirth] = useState<number | null>(null);
  const [principal, setPrincipal] = useState<number | null | undefined>(undefined);
  if (!model) return null;
  const p = model.data.profile;
  const plan = payoutPlan(model.data, model.projections);
  const accounts = model.data.accounts;
  return (
    <section data-screen="explore" data-sub="plan">
      <button type="button" className="btn link" onClick={() => history.length > 1 ? history.back() : go("explore")}><IconBack size={18} /> 뒤로</button>
      <Card title="연금 받는 계획" testId="payout-plan">
        <div className="row" style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div className="field" style={{ flex: 1, minWidth: 140 }}><label htmlFor="pl-birth">출생 연도</label>
            <input id="pl-birth" inputMode="numeric" value={birth ?? p.birthYear ?? ""} onChange={(e) => setBirth(Number(e.target.value.replace(/\D/g, "")) || null)} /></div>
          <div style={{ flex: 2, minWidth: 200 }}>
            <MoneyInput id="pl-dc" label="DC 안 퇴직금 원금(모르면 비움)" value={principal === undefined ? p.dcRetirePrincipal : principal} onChange={setPrincipal} />
          </div>
          <button type="button" className="btn primary" style={{ marginBottom: 12 }} onClick={() => saveProfile({ birthYear: birth ?? p.birthYear, dcRetirePrincipal: principal === undefined ? p.dcRetirePrincipal : principal })}>저장</button>
        </div>
        {!p.birthYear && <p className="banner warn small">출생 연도를 넣으면 나이별 연금소득세율로 계산해요(지금은 60세로 봐요).</p>}
        <div className="table-wrap">
          <table className="simple">
            <thead><tr><th>연도(나이)</th>{accounts.map((a) => <th key={a.id}>{a.name}</th>)}<th>국민연금</th><th>세금</th><th>세후 월</th></tr></thead>
            <tbody>
              {plan.map((y) => (
                <tr key={y.year}>
                  <td>{y.year}{y.age ? ` (${y.age})` : ""}</td>
                  {accounts.map((a) => {
                    const c = y.cells.find((x) => x.accountId === a.id);
                    return <td key={a.id} className={c?.overLimit ? "warn-text" : undefined}>{c ? man(c.amount) : "-"}{c?.overLimit ? " (한도 초과)" : ""}</td>;
                  })}
                  <td>{man(y.nationalPension)}</td>
                  <td>{man(y.totalTax)}{y.privateTaxable > 15_000_000 && <><br /><Badge tone="warn">{y.method}</Badge></>}</td>
                  <td><strong>{man(y.netMonthly)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">원금은 두고 분배금만 받는다고 봤어요(정기 인출을 넣은 계좌는 그 금액). '한도 초과'는 연금 수령 한도를 넘는 해예요(넘는 금액은 16.5% 기타소득세).</p>
      </Card>
      <Card title="세금이 적게 나오는 인출 순서">
        <ol style={{ paddingLeft: 20, margin: 0 }}>{withdrawalOrder(model.data).map((s) => <li key={s} style={{ marginBottom: 6 }}>{s}</li>)}</ol>
      </Card>
      <Card title="건강보험료 영향" testId="health">
        {plan.filter((y, i) => i === 0 || y.nationalPension > 0).slice(0, 3).map((y) => (
          <p key={y.year}>
            {y.year}년: {y.health.judged ? (y.health.keeps ? <Badge tone="good">피부양자 유지 가능</Badge> : <><Badge tone="warn">피부양자 탈락 예상</Badge> 지역보험료(소득분) 연 약 {man(y.health.premiumAnnual)}</>) : "판정할 소득이 없어요"}
            <span className="small muted"> · 판정 소득 {man(y.health.dependentIncome)}</span>
          </p>
        ))}
        <p className="small muted">사적연금(연금저축·IRP·DC)은 지금 기준으로 건강보험료에 들어가지 않아요(제도 변경 가능). 금융소득은 1,000만 원을 넘으면 전액 들어가요. 재산·가족 요건은 반영하지 않은 대략치예요(보험료율 {pct(0.0719, 2)}).</p>
        <Disclaimer tax />
      </Card>
    </section>
  );
}
