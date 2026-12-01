// ② 내 종목: 가족이 봐도 이해되는 요약 한 줄 + 엑셀 올리기 + 계좌 탭 + 종목·예수금·기타 상품·정기 인출.
import { useState } from "react";
import { man, pctOf, shares, won, wonLabel } from "../app/format";
import { IconAlert, IconChevron, IconPlus, IconUpload } from "../app/icons";
import { go } from "../app/router";
import { useApp } from "../app/store";
import { useModel } from "../app/useModel";
import { Badge, Card, MixBar, MoneyInput, Sheet } from "../components/ui";
import { addAccount, deleteAccount, deleteHolding, deleteOtherAsset, deleteWithdrawal, moveHolding, renameAccount, saveHolding, saveOtherAsset, saveWithdrawal, setCash } from "../data/repo";
import { riskRatio, type Position } from "../domain/holdingsView";
import { ACCOUNT_TYPES, ASSET_TYPE_LABEL, OTHER_KINDS, RETIRE_TYPES, type AccountType, type AssetType, type OtherKind } from "../domain/types";
import { EmptyStart } from "./Goal";
import ImportPanel from "./ImportPanel";

/** "총 3억 2,000만 원 · 배당형 60% · 채권 20% · 성장형 20% · 월 예상 분배금 210만 원" */
export function familyLine(total: number, byType: Record<AssetType, number>, monthly: number): string {
  const share = (t: AssetType[]) => (total ? Math.round((t.reduce((s, x) => s + byType[x], 0) / total) * 100) : 0);
  const parts = [
    ["배당형", share(["divgrowth", "cc"])],
    ["채권·예금", share(["bond", "cash"])],
    ["성장형", share(["growth"])],
    ["리츠", share(["reit"])],
  ].filter(([, v]) => (v as number) > 0).map(([k, v]) => `${k} ${v}%`);
  return [`총 ${wonLabel(total)}`, ...parts, `월 예상 분배금 ${man(monthly)}`].join(" · ");
}

export default function Holdings({ parts }: { parts: string[] }) {
  const model = useModel();
  const [accountId, setAccountId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | { kind: "account" | "holding" | "other" | "cash" | "withdrawal"; id?: string }>(null);
  if (parts[0] === "import") return <ImportPanel initialAccount={accountId ?? undefined} />;
  if (!model) return <p className="muted">불러오는 중이에요…</p>;
  const { data, summary, pos } = model;
  if (model.empty && data.accounts.length === 0) return <section data-screen="holdings"><EmptyStart /></section>;
  const account = data.accounts.find((a) => a.id === accountId) ?? data.accounts[0];
  const mine = pos.filter((p) => p.accountId === account?.id);
  const holdings = mine.filter((p) => p.code !== null || data.holdings.some((h) => h.id === p.key));
  const others = data.otherAssets.filter((o) => o.accountId === account?.id);
  const cash = data.cash.find((c) => c.accountId === account?.id)?.amount ?? 0;
  const withdrawals = data.withdrawals.filter((w) => w.accountId === account?.id);
  const accountTotal = mine.reduce((s, p) => s + p.value, 0);
  const risk = account && RETIRE_TYPES.includes(account.type) ? riskRatio(account, pos) : null;

  return (
    <section data-screen="holdings" className="grid-2">
      <Card className="span-2" testId="family-line">
        <p style={{ fontSize: 18, fontWeight: 700, margin: "0 0 10px" }}>{familyLine(summary.total, summary.byType, summary.monthlyDist)}</p>
        <MixBar parts={summary.byType} />
      </Card>
      <div className="span-2">
        <button type="button" className="btn primary big" data-testid="go-import" onClick={() => go("holdings/import")}><IconUpload /> 엑셀 올리기·붙여넣기</button>
      </div>

      <div className="span-2 row" style={{ alignItems: "flex-start" }}>
        <div className="seg" role="group" aria-label="계좌" style={{ flex: 1 }}>
          {data.accounts.map((a) => <button key={a.id} type="button" aria-pressed={account?.id === a.id} onClick={() => setAccountId(a.id)}>{a.name}</button>)}
        </div>
        <button type="button" className="icon-btn" aria-label="계좌 추가" onClick={() => setSheet({ kind: "account" })}><IconPlus /></button>
      </div>

      {account && (
        <Card className="span-2" testId="account-card"
          title={<span>{account.name} <span className="small muted">{account.type} · {wonLabel(accountTotal)}</span></span>}
          action={<button type="button" className="btn link" onClick={() => setSheet({ kind: "account", id: account.id })}>계좌 고치기</button>}>
          {risk !== null && (
            <p className={`small ${risk > 0.7 ? "warn-text" : "muted"}`}>위험자산 {Math.round(risk * 100)}% (퇴직연금 한도 70%)</p>
          )}
          <ul className="list" data-testid="holding-list">
            {holdings.map((p) => <HoldingRow key={p.key} p={p} qty={data.holdings.find((h) => h.id === p.key)?.qty ?? null} onOpen={() => setSheet({ kind: "holding", id: p.key })} />)}
            {others.map((o) => (
              <li key={o.id}>
                <button type="button" className="item row" onClick={() => setSheet({ kind: "other", id: o.id })}>
                  <span><strong>{o.name}</strong><span className="small muted" style={{ display: "block" }}>{o.kind}{o.rate !== null ? ` · 연 ${o.rate}%` : ""}{o.maturity ? ` · 만기 ${o.maturity}` : ""}</span></span>
                  <span>{wonLabel(o.amount)}</span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" className="item row" onClick={() => setSheet({ kind: "cash" })} data-testid="cash-row">
                <span><strong>예수금</strong><span className="small muted" style={{ display: "block" }}>현금</span></span>
                <span>{wonLabel(cash)}</span>
              </button>
            </li>
          </ul>
          <div className="row" style={{ flexWrap: "wrap", justifyContent: "flex-start", gap: 8, marginTop: 8 }}>
            <button type="button" className="btn" onClick={() => setSheet({ kind: "other" })}><IconPlus size={18} /> 예금·이율보증형·펀드·채권</button>
            <button type="button" className="btn" onClick={() => setSheet({ kind: "withdrawal" })}><IconPlus size={18} /> 정기 인출</button>
          </div>
          {withdrawals.length > 0 && (
            <details className="fold" open>
              <summary>정기 인출</summary>
              <ul className="list">
                {withdrawals.map((w) => (
                  <li key={w.id} className="row">
                    <span>{w.repeat === "monthly" ? `매달 ${w.day}일` : `매년 ${w.month}월 ${w.day}일`} {man(w.amount)}{w.startYear ? ` (${w.startYear}년부터)` : ""}</span>
                    <button type="button" className="btn link" onClick={() => void deleteWithdrawal(w.id)}>지우기</button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      )}

      {summary.erodingCount > 0 && (
        <button type="button" className="banner warn span-2 row" style={{ border: 0, width: "100%", textAlign: "left" }} onClick={() => go("explore/replace")} data-testid="erode-box">
          <span style={{ display: "inline-flex", gap: 8 }}><IconAlert size={20} /> 원금 감소 {summary.erodingCount}종목 → 교체 후보 보기</span><IconChevron size={18} />
        </button>
      )}

      {sheet?.kind === "account" && <AccountSheet id={sheet.id} onClose={() => setSheet(null)} onCreated={(id) => setAccountId(id)} />}
      {sheet?.kind === "holding" && account && <HoldingSheet id={sheet.id!} onClose={() => setSheet(null)} />}
      {sheet?.kind === "other" && account && <OtherSheet accountId={account.id} id={sheet.id} onClose={() => setSheet(null)} />}
      {sheet?.kind === "cash" && account && <CashSheet accountId={account.id} amount={cash} onClose={() => setSheet(null)} />}
      {sheet?.kind === "withdrawal" && account && <WithdrawalSheet accountId={account.id} onClose={() => setSheet(null)} />}
    </section>
  );
}

function HoldingRow({ p, qty, onOpen }: { p: Position; qty: number | null; onOpen: () => void }) {
  return (
    <li>
      <button type="button" className="item row" onClick={onOpen} data-testid="holding-row">
        <span style={{ minWidth: 0 }}>
          <strong className={p.eroding ? "warn-text" : undefined}>{p.name}</strong>
          <span className="small muted" style={{ display: "block" }}>
            {ASSET_TYPE_LABEL[p.type]}{qty !== null ? ` · ${shares(qty)}` : ""}
            {p.delisted && <> · <Badge tone="warn">상장폐지</Badge></>}
            {p.eroding && <> · <Badge tone="warn">원금 감소</Badge></>}
          </span>
        </span>
        <span style={{ textAlign: "right", flexShrink: 0 }}>
          {wonLabel(p.value)}
          <span className="small muted" style={{ display: "block" }}>분배율 {pctOf(p.yield * 100)} / 실제 수익 {pctOf(p.ret1y)}</span>
        </span>
      </button>
    </li>
  );
}

function AccountSheet({ id, onClose, onCreated }: { id?: string; onClose: () => void; onCreated: (id: string) => void }) {
  const model = useModel();
  const existing = model?.data.accounts.find((a) => a.id === id);
  const [name, setName] = useState(existing?.name ?? "");
  const [type, setType] = useState<AccountType>(existing?.type ?? "IRP");
  const [confirm, setConfirm] = useState(false);
  return (
    <Sheet title={existing ? "계좌 고치기" : "계좌 추가"} onClose={onClose}>
      <div className="field"><label htmlFor="acc-name">계좌 이름</label><input id="acc-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 미래에셋 DC" /></div>
      {!existing && (
        <div className="field"><label htmlFor="acc-type">종류</label>
          <select id="acc-type" value={type} onChange={(e) => setType(e.target.value as AccountType)}>{ACCOUNT_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        </div>
      )}
      <button type="button" className="btn primary big" onClick={async () => {
        if (existing) await renameAccount(existing.id, name || existing.name);
        else onCreated((await addAccount(name || type, type)).id);
        onClose();
      }}>저장</button>
      {existing && (
        <div style={{ marginTop: 16 }}>
          <label className="row" style={{ justifyContent: "flex-start", gap: 8 }}><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> 이 계좌와 안의 종목을 모두 지웁니다</label>
          <button type="button" className="btn" disabled={!confirm} onClick={async () => { await deleteAccount(existing.id); onClose(); }}>계좌 지우기</button>
        </div>
      )}
    </Sheet>
  );
}

function HoldingSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const model = useModel();
  const etfMap = useApp((s) => s.etfMap);
  const h = model?.data.holdings.find((x) => x.id === id);
  const [qty, setQty] = useState<number | null>(h?.qty ?? null);
  const [avg, setAvg] = useState<number | null>(h?.avgPrice ?? null);
  const [moveTo, setMoveTo] = useState(h?.accountId ?? "");
  if (!h || !model) return null;
  const price = etfMap.get(h.code)?.price || h.curPrice || h.avgPrice;
  const pnl = qty && avg ? qty * (price - avg) : 0;
  return (
    <Sheet title={h.name} onClose={onClose} testId="holding-sheet">
      <p className="small muted">{h.code || "코드 없음"} · 현재가 {won(price)}</p>
      <MoneyInput id="h-qty" label="수량" value={qty} onChange={setQty} />
      <MoneyInput id="h-avg" label="평균단가(원)" value={avg} onChange={setAvg} />
      <p className={pnl < 0 ? "warn-text" : "good-text"}>손익 {won(pnl)}{avg ? ` (${((price / avg - 1) * 100).toFixed(1)}%)` : ""}</p>
      <div className="field"><label htmlFor="h-move">계좌 옮기기</label>
        <select id="h-move" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>{model.data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      </div>
      <div className="stack">
        <button type="button" className="btn primary big" onClick={async () => {
          await saveHolding({ accountId: h.accountId, code: h.code, name: h.name, qty: qty ?? 0, avgPrice: avg ?? 0, curPrice: h.curPrice, priceAsOf: h.priceAsOf });
          if (moveTo !== h.accountId) await moveHolding(h.id, moveTo);
          onClose();
        }}>저장</button>
        {h.code && <button type="button" className="btn" onClick={() => go(`explore/etf/${h.code}`)}>ETF 상세 보기</button>}
        <button type="button" className="btn" onClick={async () => { await deleteHolding(h.id); onClose(); }}>이 종목 지우기</button>
      </div>
    </Sheet>
  );
}

function OtherSheet({ accountId, id, onClose }: { accountId: string; id?: string; onClose: () => void }) {
  const model = useModel();
  const o = model?.data.otherAssets.find((x) => x.id === id);
  const [name, setName] = useState(o?.name ?? "");
  const [kind, setKind] = useState<OtherKind>(o?.kind ?? "예금");
  const [amount, setAmount] = useState<number | null>(o?.amount ?? null);
  const [rate, setRate] = useState(o?.rate?.toString() ?? "");
  const [maturity, setMaturity] = useState(o?.maturity ?? "");
  return (
    <Sheet title={o ? "기타 상품 고치기" : "기타 상품 넣기"} onClose={onClose}>
      <div className="field"><label htmlFor="o-name">이름</label><input id="o-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: ○○저축은행 정기예금" /></div>
      <div className="field"><label htmlFor="o-kind">종류</label><select id="o-kind" value={kind} onChange={(e) => setKind(e.target.value as OtherKind)}>{OTHER_KINDS.map((k) => <option key={k}>{k}</option>)}</select></div>
      <MoneyInput id="o-amount" label="현재 금액(원)" value={amount} onChange={setAmount} />
      <div className="field"><label htmlFor="o-rate">금리(연 %, 없으면 비움)</label><input id="o-rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></div>
      <div className="field"><label htmlFor="o-mat">만기일</label><input id="o-mat" type="date" value={maturity} onChange={(e) => setMaturity(e.target.value)} /></div>
      <div className="stack">
        <button type="button" className="btn primary big" disabled={!name || !amount} onClick={async () => {
          await saveOtherAsset({ id: o?.id, accountId, name, kind, amount: amount ?? 0, rate: rate ? Number(rate) : null, maturity: maturity || null });
          onClose();
        }}>저장</button>
        {o && <button type="button" className="btn" onClick={async () => { await deleteOtherAsset(o.id); onClose(); }}>지우기</button>}
      </div>
    </Sheet>
  );
}

function CashSheet({ accountId, amount, onClose }: { accountId: string; amount: number; onClose: () => void }) {
  const [v, setV] = useState<number | null>(amount);
  return (
    <Sheet title="예수금" onClose={onClose}>
      <MoneyInput id="cash" label="예수금(원)" value={v} onChange={setV} hint="엑셀에 예수금이 있으면 올릴 때 자동으로 들어가요." />
      <button type="button" className="btn primary big" onClick={async () => { await setCash(accountId, v ?? 0); onClose(); }}>저장</button>
    </Sheet>
  );
}

function WithdrawalSheet({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  const [repeat, setRepeat] = useState<"yearly" | "monthly">("yearly");
  const [month, setMonth] = useState(1);
  const [day, setDay] = useState(5);
  const [amount, setAmount] = useState<number | null>(5_000_000);
  const [startYear, setStartYear] = useState<string>("2031");
  return (
    <Sheet title="정기 인출" onClose={onClose}>
      <div className="seg" role="group" aria-label="반복">
        <button type="button" aria-pressed={repeat === "yearly"} onClick={() => setRepeat("yearly")}>매년</button>
        <button type="button" aria-pressed={repeat === "monthly"} onClick={() => setRepeat("monthly")}>매달</button>
      </div>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        {repeat === "yearly" && <div className="field" style={{ flex: 1 }}><label htmlFor="w-m">월</label><input id="w-m" type="number" min={1} max={12} value={month} onChange={(e) => setMonth(Number(e.target.value))} /></div>}
        <div className="field" style={{ flex: 1 }}><label htmlFor="w-d">일</label><input id="w-d" type="number" min={1} max={31} value={day} onChange={(e) => setDay(Number(e.target.value))} /></div>
      </div>
      <MoneyInput id="w-amt" label="금액(원)" value={amount} onChange={setAmount} />
      <div className="field"><label htmlFor="w-y">시작 연도(비우면 바로)</label><input id="w-y" inputMode="numeric" value={startYear} onChange={(e) => setStartYear(e.target.value)} /></div>
      <p className="small muted">예상 계산에 넣고, 날짜 2주 전에 '이번 달 할 일'로 알려 드려요.</p>
      <button type="button" className="btn primary big" disabled={!amount} onClick={async () => {
        await saveWithdrawal({ accountId, repeat, month, day, amount: amount ?? 0, startYear: startYear ? Number(startYear) : null, note: "" });
        onClose();
      }}>저장</button>
    </Sheet>
  );
}
