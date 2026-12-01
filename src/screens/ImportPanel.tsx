// 입력 4가지(엑셀·붙여넣기·직접 입력·사진) → 열 고르기(필요할 때) → 미리보기 → [이 계좌 전체 바꾸기]/[바뀐 것만 반영]
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { man, shares, won } from "../app/format";
import { IconBack } from "../app/icons";
import { go } from "../app/router";
import { useApp, useAppData } from "../app/store";
import EtfPicker from "../components/EtfPicker";
import { Badge, Card } from "../components/ui";
import { db } from "../data/db";
import { addAccount, applyImportToAccount, saveImportProfile } from "../data/repo";
import { ACCOUNT_TYPES, type AccountType, type Holding, type ImportField } from "../domain/types";
import { applyHoldings, countByStatus, diffHoldings, resolveRows, type ApplyMode } from "../importers/applyImport";
import { importExcel } from "../importers/excelImport";
import { FIELD_LABEL, parseTable, textToTable, type ColumnMap, type ImportRow, type TableResult } from "../importers/table";
import PhotoImport from "./PhotoImport";
import { findByName } from "../importers/etfSearch";
import { readAiKey } from "./AiKeyCard";

type Tab = "excel" | "paste" | "manual" | "photo";
const STATUS_LABEL = { new: "새 종목", changed: "수량·평단 바뀜", same: "그대로", removed: "엑셀에 없음" } as const;

export default function ImportPanel({ initialAccount }: { initialAccount?: string }) {
  const data = useAppData();
  const index = useApp((s) => s.index);
  const sample = useApp((s) => s.sample);
  const profiles = useLiveQuery(() => db().importProfiles.toArray(), []);
  const hasAiKey = !!readAiKey();
  const [tab, setTab] = useState<Tab>("excel");
  const [accountId, setAccountId] = useState<string>(initialAccount ?? "");
  const [newType, setNewType] = useState<AccountType>("DC");
  const [result, setResult] = useState<(TableResult & { table: unknown[][] }) | null>(null);
  const [manual, setManual] = useState<ImportRow[]>([]);
  const [paste, setPaste] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const accounts = data?.accounts ?? [];
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const saved = (sig: string) => profiles?.find((p) => p.id === sig)?.columns as ColumnMap | undefined;

  const rows: ImportRow[] = tab === "manual" ? manual : result && !result.needsColumnPick ? result.rows : [];
  const incoming: Holding[] = useMemo(() => (account ? resolveRows(rows, index, account.id) : []), [rows, index, account]);
  const current = data && account ? data.holdings.filter((h) => h.accountId === account.id) : [];
  const diff = useMemo(() => diffHoldings(current, incoming), [current, incoming]);
  const counts = countByStatus(diff);

  async function readFile(file: File) {
    setError(null); setDone(null);
    try {
      const r = importExcel(await file.arrayBuffer(), file.name, saved);
      setResult({ ...r, table: r.sheetTable });
      if (!r.needsColumnPick && r.rows.length === 0) setError("종목 줄을 찾지 못했어요. 열 고르기로 직접 정해 주세요.");
    } catch (e) {
      setError(`파일을 읽지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  function readPaste() {
    setError(null); setDone(null);
    const table = textToTable(paste);
    const r = parseTable(table, saved);
    setResult({ ...r, table });
    if (!table.length) setError("붙여 넣은 내용이 없어요.");
  }
  async function apply(mode: ApplyMode) {
    if (!account) return;
    const next = applyHoldings(current, incoming, mode);
    const cash = tab === "manual" ? null : result?.cash ?? null;
    await applyImportToAccount(account.id, next, cash);
    setDone(`${account.name}에 ${mode === "replace" ? "전체 바꾸기" : "바뀐 것만 반영"}로 저장했어요${sample ? "(샘플이라 저장되지 않아요)" : ""}.`);
    setResult(null); setManual([]); setPaste("");
  }

  return (
    <section data-screen="holdings" data-sub="import">
      <button type="button" className="btn link" onClick={() => go("holdings")}><IconBack size={18} /> 내 종목</button>
      <Card title="어느 계좌에 넣을까요?">
        {accounts.length > 0 ? (
          <div className="seg" role="group" aria-label="계좌">
            {accounts.map((a) => <button key={a.id} type="button" aria-pressed={account?.id === a.id} onClick={() => setAccountId(a.id)}>{a.name}</button>)}
          </div>
        ) : <p className="lead">먼저 계좌를 하나 만들어요.</p>}
        <details className="fold" open={accounts.length === 0}>
          <summary>새 계좌 만들기</summary>
          <div className="row" style={{ gap: 8 }}>
            <select aria-label="계좌 종류" value={newType} onChange={(e) => setNewType(e.target.value as AccountType)} className="btn">
              {ACCOUNT_TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
            <button type="button" className="btn primary" data-testid="import-new-account"
              onClick={async () => { const a = await addAccount(newType, newType); setAccountId(a.id); }}>{newType} 계좌 만들기</button>
          </div>
        </details>
      </Card>

      {account && (
        <Card>
          <div className="seg" role="group" aria-label="입력 방법">
            <button type="button" aria-pressed={tab === "excel"} onClick={() => { setTab("excel"); setResult(null); }}>엑셀 올리기</button>
            <button type="button" aria-pressed={tab === "paste"} onClick={() => { setTab("paste"); setResult(null); }}>붙여넣기</button>
            <button type="button" aria-pressed={tab === "manual"} onClick={() => setTab("manual")}>직접 입력</button>
            {hasAiKey && <button type="button" aria-pressed={tab === "photo"} onClick={() => setTab("photo")}>사진</button>}
          </div>
          <div style={{ marginTop: 14 }}>
            {tab === "excel" && (
              <div className="field">
                <label htmlFor="excel-file">증권사 잔고 엑셀(.xlsx, .xls, .csv)</label>
                <input id="excel-file" type="file" accept=".xlsx,.xls,.csv" data-testid="excel-file" onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])} />
                <span className="small muted">HTS 잔고 화면에서 엑셀로 저장한 파일을 그대로 올리면 돼요. 머리글(종목명·수량·평균단가)을 찾아서 읽어요.</span>
              </div>
            )}
            {tab === "paste" && (
              <div className="field">
                <label htmlFor="paste-box">HTS·MTS·웹 표를 드래그해 복사한 뒤 붙여 넣기</label>
                <textarea id="paste-box" data-testid="paste-box" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"종목명\t종목코드\t보유수량\t평균단가\nKODEX 200\t069500\t10\t30,000"} />
                <button type="button" className="btn primary" onClick={readPaste} disabled={!paste.trim()}>읽기</button>
              </div>
            )}
            {tab === "manual" && <ManualEntry onAdd={(r) => setManual((m) => [...m.filter((x) => x.code !== r.code), r])} rows={manual} onRemove={(id) => setManual((m) => m.filter((x) => (x.code || x.name) !== id))} />}
            {tab === "photo" && <PhotoImport onRows={(r) => { setManual(r.map((x) => (x.code || !index ? x : { ...x, code: findByName(index, x.name)?.code ?? "" }))); setTab("manual"); }} />}
          </div>
          {error && <p className="banner warn" role="alert">{error}</p>}
          {done && <p className="banner info" role="status" data-testid="import-done">{done}</p>}
        </Card>
      )}

      {result?.needsColumnPick && (
        <ColumnPicker result={result} onPick={async (headerIndex, columns) => {
          const r = parseTable(result.table, undefined, { headerIndex, columns });
          setResult({ ...r, table: result.table });
          await saveImportProfile(r.signature, columns as Record<string, number>);
        }} />
      )}

      {account && incoming.length > 0 && (
        <Card title="미리보기" testId="import-preview">
          <p className="lead">
            새 종목 {counts.new} · 바뀐 종목 {counts.changed} · 그대로 {counts.same} · 엑셀에 없는 종목 {counts.removed}
            {result?.cash != null && tab !== "manual" && ` · 예수금 ${won(result.cash)}`}
          </p>
          <div className="table-wrap">
            <table className="simple">
              <thead><tr><th>종목</th><th>상태</th><th>수량</th><th>평균단가</th></tr></thead>
              <tbody>
                {diff.map((d) => (
                  <tr key={d.key}>
                    <td style={{ whiteSpace: "normal" }}>{d.name}{!d.code && <span className="small warn-text"> (코드 없음)</span>}</td>
                    <td><Badge tone={d.status === "removed" ? "warn" : d.status === "new" ? "good" : undefined}>{STATUS_LABEL[d.status]}</Badge></td>
                    <td>{d.after ? shares(d.after.qty) : shares(d.before!.qty)}</td>
                    <td>{won(d.after?.avgPrice ?? d.before?.avgPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result && result.skipped.length > 0 && <p className="small muted">건너뛴 줄: {result.skipped.slice(0, 5).join(", ")}</p>}
          <div className="stack" style={{ marginTop: 12 }}>
            <button type="button" className="btn primary big" data-testid="apply-replace" onClick={() => void apply("replace")}>이 계좌 전체 바꾸기</button>
            <button type="button" className="btn big" data-testid="apply-changed" onClick={() => void apply("changedOnly")}>바뀐 것만 반영(엑셀에 없는 종목은 그대로)</button>
          </div>
          <p className="small muted">합계 {man(incoming.reduce((s, h) => s + h.qty * (h.curPrice || h.avgPrice), 0))} · 저장할 때마다 이 계좌의 이 달 평가액을 기록해요(원금 지킴이).</p>
        </Card>
      )}
    </section>
  );
}

function ManualEntry({ onAdd, rows, onRemove }: { onAdd: (r: ImportRow) => void; rows: ImportRow[]; onRemove: (code: string) => void }) {
  const [picked, setPicked] = useState<{ code: string; name: string; price: number | null } | null>(null);
  const [qty, setQty] = useState("");
  const [avg, setAvg] = useState("");
  const q = Number(qty.replace(/,/g, "")), a = Number(avg.replace(/,/g, ""));
  const pnl = picked?.price && q && a ? q * (picked.price - a) : null;
  return (
    <div>
      <EtfPicker onPick={(e) => setPicked({ code: e.code, name: e.name, price: e.price })} />
      {picked && (
        <div className="card" style={{ background: "var(--brand-soft)" }} data-testid="manual-picked">
          <strong>{picked.name}</strong> <span className="small muted">{picked.code} · 현재가 {won(picked.price)}</span>
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <div className="field" style={{ flex: 1 }}><label htmlFor="m-qty">수량</label><input id="m-qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
            <div className="field" style={{ flex: 1 }}><label htmlFor="m-avg">평균단가(원)</label><input id="m-avg" inputMode="decimal" value={avg} onChange={(e) => setAvg(e.target.value)} /></div>
          </div>
          {pnl !== null && <p className={pnl < 0 ? "warn-text" : "good-text"}>손익 {won(pnl)} ({((picked.price! / a - 1) * 100).toFixed(1)}%)</p>}
          <button type="button" className="btn primary" disabled={!q} onClick={() => { onAdd({ code: picked.code, name: picked.name, qty: q, avgPrice: a || 0, curPrice: picked.price, value: null }); setPicked(null); setQty(""); setAvg(""); }}>목록에 넣기</button>
        </div>
      )}
      {rows.length > 0 && (
        <ul className="list">
          {rows.map((r) => (
            <li key={r.code || r.name} className="row" data-testid="manual-row"><span>{r.name} · {shares(r.qty)}</span><button type="button" className="btn link" onClick={() => onRemove(r.code || r.name)}>빼기</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

const PICK_FIELDS: ImportField[] = ["name", "code", "qty", "avgPrice", "curPrice", "value"];

function ColumnPicker({ result, onPick }: { result: TableResult & { table: unknown[][] }; onPick: (headerIndex: number, columns: ColumnMap) => void }) {
  const [headerIndex, setHeaderIndex] = useState(Math.max(0, result.headerIndex));
  const [cols, setCols] = useState<ColumnMap>(result.columns);
  const header = (result.table[headerIndex] ?? []).map((c) => String(c ?? ""));
  const width = Math.max(...result.table.slice(0, 10).map((r) => r.length), 1);
  const options = Array.from({ length: width }, (_, i) => ({ i, label: `${i + 1}번째 열${header[i] ? ` (${header[i]})` : ""}` }));
  return (
    <Card title="열 고르기" testId="column-picker">
      <p className="lead">머리글을 찾지 못했어요. 어느 열이 무엇인지 골라 주세요. 한 번 고르면 다음부터는 자동으로 읽어요.</p>
      <div className="field">
        <label htmlFor="hdr">머리글 줄</label>
        <select id="hdr" value={headerIndex} onChange={(e) => setHeaderIndex(Number(e.target.value))}>
          {result.table.slice(0, 15).map((r, i) => <option key={i} value={i}>{i + 1}번째 줄: {(r as unknown[]).slice(0, 4).map(String).join(" | ")}</option>)}
        </select>
      </div>
      {PICK_FIELDS.map((f) => (
        <div className="field" key={f}>
          <label htmlFor={`col-${f}`}>{FIELD_LABEL[f]}{f === "name" || f === "qty" ? " (꼭)" : ""}</label>
          <select id={`col-${f}`} value={cols[f] ?? ""} onChange={(e) => setCols({ ...cols, [f]: e.target.value === "" ? undefined : Number(e.target.value) })}>
            <option value="">없음</option>
            {options.map((o) => <option key={o.i} value={o.i}>{o.label}</option>)}
          </select>
        </div>
      ))}
      <button type="button" className="btn primary" disabled={cols.qty === undefined || (cols.name === undefined && cols.code === undefined)} onClick={() => onPick(headerIndex, cols)}>이 설정으로 읽기</button>
    </Card>
  );
}
