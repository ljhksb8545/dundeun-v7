// ① 내 목표(첫 화면): 큰 숫자 하나(예상 세후 월 수령액) + 원금 지킴이 + 이번 달 할 일.
import { useMemo, useState } from "react";
import { manNumber, man, signedPct } from "../app/format";
import { IconAlert, IconCheck, IconChevron, IconShield, IconUpload } from "../app/icons";
import { go } from "../app/router";
import { useApp } from "../app/store";
import { useModel } from "../app/useModel";
import { usePlainWords } from "../app/usePlainWords";
import { goalSentence } from "../domain/explain";
import LineChart from "../components/LineChart";
import { Badge, Card, Disclaimer, Progress } from "../components/ui";

export function EmptyStart() {
  const enterSample = useApp((s) => s.enterSample);
  return (
    <Card testId="empty-start">
      <h2>엑셀 올리기부터 해 보세요</h2>
      <p className="lead">증권사에서 잔고를 엑셀로 저장해 올리거나, 표를 복사해 붙여 넣으면 퇴직 후 세후 월 수령액을 바로 계산해요.</p>
      <div className="stack" style={{ marginTop: 14 }}>
        <button type="button" className="btn primary big" onClick={() => go("holdings/import")}><IconUpload /> 엑셀 올리기·붙여넣기</button>
        <button type="button" className="btn big" onClick={() => go("settings/import")}>v6 데이터 가져오기</button>
        <button type="button" className="btn link" onClick={() => void enterSample()} data-testid="sample-start">샘플로 먼저 둘러보기</button>
      </div>
    </Card>
  );
}

export default function Goal() {
  const model = useModel();
  const [phase, setPhase] = useState<"before" | "after">("before");
  const chart = useMemo(() => {
    const s = model?.guard.series ?? [];
    return { xs: s.map((p) => new Date(`${p.month}-01T00:00:00`).getTime() / 1000), ys: s.map((p) => p.value) };
  }, [model]);
  const r0 = model && !model.empty ? (phase === "before" ? model.before : model.after) : null;
  const rule = r0 ? goalSentence({ phaseLabel: phase === "before" ? "퇴직 직후" : "국민연금 시작 뒤", netMonthly: r0.netMonthly, target: model!.data.profile.targetMonthly, targetPct: r0.targetPct, gapMonthly: r0.gapMonthly }) : "";
  const plain = usePlainWords(rule);
  if (!model) return <p className="muted">불러오는 중이에요…</p>;
  if (model.empty) return <section data-screen="goal"><EmptyStart /></section>;
  const r = phase === "before" ? model.before : model.after;
  const p = model.data.profile;
  const retireYear = Number(p.retireYm.slice(0, 4));
  const npYear = Number(p.nationalPensionStartYm.slice(0, 4));
  const g = model.guard;
  return (
    <section data-screen="goal" className="grid-2">
      <Card className="span-2" testId="goal-big">
        <div className="seg two" role="group" aria-label="국민연금 전후">
          <button type="button" aria-pressed={phase === "before"} onClick={() => setPhase("before")}>퇴직 직후<br /><span className="small">{retireYear + 1}년~</span></button>
          <button type="button" aria-pressed={phase === "after"} onClick={() => setPhase("after")}>국민연금 시작 뒤<br /><span className="small">{Math.max(npYear + 1, retireYear + 1)}년~</span></button>
        </div>
        <p className="lead" style={{ marginTop: 12 }}>퇴직 후 예상 세후 월 수령액</p>
        <p className="big-number" data-testid="net-monthly">{manNumber(r.netMonthly)}<small>만 원</small></p>
        <Progress ratio={r.targetPct / 100} label="목표 대비" />
        <div className="row" style={{ marginTop: 8, flexWrap: "wrap" }}>
          <span>목표 {man(p.targetMonthly)}의 <strong>{Math.round(r.targetPct)}%</strong></span>
          <span className={r.gapMonthly < 0 ? "warn-text" : "good-text"} style={{ fontWeight: 700 }}>
            월 {man(Math.abs(r.gapMonthly))} {r.gapMonthly < 0 ? "부족" : "여유"}
          </span>
        </div>
        <p className="small" data-testid="goal-sentence" style={{ marginBottom: 0 }}>{plain.text}{plain.byAi && <span className="muted"> (AI가 쉬운 말로 바꿈, 숫자는 계산 그대로)</span>}</p>
        <details className="fold">
          <summary>어떻게 계산했나요?</summary>
          <p className="small muted">
            지금 자산이 {p.retireYm.replace("-", "년 ")}월까지 유형별 과거 실제 수익(연 7%까지만)으로 자라고, 퇴직 뒤에는 원금을 두고 분배금만 받는다고 봤어요.
            세금: 연금계좌 {r.privatePension.method}{r.privatePension.overThreshold ? "(사적연금 1,500만 원 초과)" : ""}, 일반계좌 15.4%, ISA 200만 원 넘는 부분 9.9%.
            {phase === "after" && ` 국민연금 월 ${man(r.nationalPension.grossMonthly)}(세금 약 ${man(r.nationalPension.taxMonthly)}) 포함.`}
          </p>
          <div className="table-wrap">
            <table className="simple">
              <thead><tr><th>계좌</th><th>연 분배금(세전)</th><th>세금</th></tr></thead>
              <tbody>{r.byAccount.map((b) => <tr key={b.account.id}><td>{b.account.name}</td><td>{man(b.grossAnnual)}</td><td>{man(b.taxAnnual)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
        <button type="button" className="btn link" onClick={() => go("explore/plan")} data-testid="go-plan">연금 받는 계획 보기 <IconChevron size={18} /></button>
      </Card>

      <Card title={<span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><IconShield /> 원금 지킴이</span>} testId="guard"
        action={g.changePct !== null ? <Badge tone={g.eroding ? "warn" : "good"}>최근 {g.months}개월 원금 {signedPct(g.changePct)}</Badge> : undefined}>
        <LineChart xs={chart.xs} ys={chart.ys} color={g.eroding ? "warn" : "brand"} label="월별 총평가액 추이" format={(v) => `${Math.round((v / 1e8) * 10) / 10}억`} />
        <p className={`small ${g.eroding ? "warn-text" : "muted"}`} style={{ marginBottom: 0 }}>{g.message}</p>
      </Card>

      <Card title="이번 달 할 일" testId="todos">
        {model.todos.length === 0 && <p className="lead">지금은 할 일이 없어요.</p>}
        <ul className="list">
          {model.todos.map((t) => (
            <li key={t.id}>
              <button type="button" className="item row" onClick={() => t.link && go(t.link)}>
                <span style={{ display: "inline-flex", gap: 8, alignItems: "flex-start" }} className={t.level === "warn" ? "warn-text" : undefined}>
                  {t.level === "warn" ? <IconAlert size={20} /> : <IconCheck size={20} />}
                  <span>{t.text}</span>
                </span>
                {t.link && <IconChevron size={18} />}
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <div className="span-2"><Disclaimer tax /></div>
    </section>
  );
}
