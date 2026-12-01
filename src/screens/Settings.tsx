// 설정(톱니바퀴): 백업·복원, 자동 백업, v6 가져오기, 구글 드라이브 동기화, Anthropic 키, 화면 밝기, 샘플, 시장 자료, 앱 정보·면책.
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { md } from "../app/format";
import { useApp } from "../app/store";
import type { ThemeMode } from "../app/themeMode";
import { Card, Disclaimer } from "../components/ui";
import { TAX_BASE_LABEL } from "../config/taxRules";
import { BackupError, backupFileName, makeBackup, parseBackup, summarize } from "../data/backup";
import { db, readAll } from "../data/db";
import { asOfLabel } from "../data/market";
import { replaceAll } from "../data/repo";
import { saveFile } from "../data/files";
import type { AppData } from "../domain/types";
import { wonLabel } from "../domain/holdingsView";
import SyncCard from "./SyncCard";
import AiKeyCard from "./AiKeyCard";

const MODES: { id: ThemeMode; label: string }[] = [
  { id: "light", label: "밝게" },
  { id: "dark", label: "어둡게" },
  { id: "auto", label: "자동(기기 설정)" },
];

interface Pending { data: AppData; source: string; when: string | null; notes?: string[] }

export default function Settings({ themeMode, onThemeMode, parts = [] }: { themeMode: ThemeMode; onThemeMode: (m: ThemeMode) => void; parts?: string[] }) {
  const sample = useApp((s) => s.sample);
  const enterSample = useApp((s) => s.enterSample);
  const exitSample = useApp((s) => s.exitSample);
  const market = useApp((s) => s.market);
  const autos = useLiveQuery(() => db().autoBackups.orderBy("createdAt").reverse().toArray(), [sample]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function exportBackup() {
    const data = await readAll();
    await saveFile(backupFileName(), JSON.stringify(makeBackup(data), null, 1), "application/json");
    setMsg("백업 파일을 저장했어요. 구글 드라이브·메일 등에 한 부 더 두면 안전해요.");
  }
  async function readBackupFile(file: File) {
    setErr(null); setMsg(null);
    try {
      const parsed = parseBackup(await file.text());
      setPending({ data: parsed.data, source: parsed.source === "v6" ? "이전 버전(v6) 데이터" : "백업 파일", when: parsed.exportedAt });
    } catch (e) {
      setErr(e instanceof BackupError ? e.message : `파일을 읽지 못했어요: ${String(e)}`);
    }
  }

  return (
    <section data-screen="settings" className="grid-2">
      {sample && (
        <Card className="span-2"><p className="banner sample">샘플을 보는 중이에요. 바꾼 내용은 저장되지 않아요.</p>
          <button type="button" className="btn primary" onClick={() => void exitSample()}>샘플 끝내기</button></Card>
      )}

      <Card title={parts[0] === "import" ? "v6 데이터 가져오기" : "백업·복원"} testId="backup" className="span-2">
        <p className="lead">바탕화면의 '든든연금_v6에서_가져오기.json'이나 백업 파일을 고르면, 미리 보고 나서 저장해요.</p>
        <div className="field">
          <label htmlFor="restore-file">백업·가져오기 파일 고르기(.json)</label>
          <input id="restore-file" type="file" accept=".json,application/json" data-testid="restore-file" disabled={sample}
            onChange={(e) => e.target.files?.[0] && void readBackupFile(e.target.files[0])} />
        </div>
        {pending && (
          <div className="banner info" data-testid="restore-preview">
            <strong>{pending.source}</strong>{pending.when ? ` · ${md(pending.when)} 만든 파일` : ""}<br />
            {(() => { const s = summarize(pending.data); return `계좌 ${s.accounts}개 · 종목 ${s.holdings}개 · 기타 상품 ${s.otherAssets}개 · 합계 약 ${wonLabel(s.total)}`; })()}
            <p className="small">지금 이 기기의 데이터는 자동 백업한 뒤 바꿔요.</p>
            <div className="row" style={{ justifyContent: "flex-start", gap: 8 }}>
              <button type="button" className="btn primary" data-testid="restore-apply" onClick={async () => { await replaceAll(pending.data, "복원"); setPending(null); setMsg("불러왔어요."); }}>이걸로 바꾸기</button>
              <button type="button" className="btn" onClick={() => setPending(null)}>취소</button>
            </div>
          </div>
        )}
        <button type="button" className="btn" onClick={() => void exportBackup()} disabled={sample} data-testid="export-backup">백업 파일 내보내기</button>
        {err && <p className="banner warn" role="alert">{err}</p>}
        {msg && <p className="banner info" role="status">{msg}</p>}
        <details className="fold">
          <summary>자동 백업(최근 5개)</summary>
          {!autos?.length && <p className="small muted">아직 없어요. 데이터를 바꿀 때마다 이 기기에 자동으로 남겨요.</p>}
          <ul className="list">
            {autos?.map((a) => (
              <li key={a.id} className="row">
                <span className="small">{new Date(a.createdAt).toLocaleString("ko-KR")} · {a.reason}</span>
                <button type="button" className="btn link" onClick={() => { const p = parseBackup(a.json); setPending({ data: p.data, source: "자동 백업", when: a.createdAt }); }}>이걸로 되돌리기</button>
              </li>
            ))}
          </ul>
        </details>
      </Card>

      <SyncCard />
      <AiKeyCard />

      <Card title="화면 밝기">
        <div className="seg" role="group" aria-label="화면 밝기">
          {MODES.map((m) => <button key={m.id} type="button" aria-pressed={themeMode === m.id} onClick={() => onThemeMode(m.id)}>{m.label}</button>)}
        </div>
      </Card>

      <Card title="샘플 데이터">
        <p className="lead">내 데이터는 그대로 두고, 샘플로 화면을 둘러볼 수 있어요(저장되지 않아요).</p>
        {sample ? <button type="button" className="btn" onClick={() => void exitSample()}>샘플 끝내기</button>
          : <button type="button" className="btn" onClick={() => void enterSample()} data-testid="enter-sample">샘플 보기</button>}
      </Card>

      <Card title="시장 자료" testId="market-info">
        <p className="lead">{asOfLabel(market.asOf)}{market.offline ? " · 인터넷이 안 돼서 마지막으로 받은 자료를 쓰는 중" : ""}</p>
        <p className="small muted">ETF {market.etfs.length.toLocaleString("ko-KR")}개 · 매일 장 마감 뒤(오후 6시 30분) 새로 만들어요.</p>
        <details className="fold"><summary>출처</summary>
          <ul className="small">{market.meta?.sources.map((s) => <li key={s.name}>{s.name}: {s.status}</li>)}</ul>
        </details>
      </Card>

      <Card title="앱 정보" className="span-2">
        <p className="lead">든든연금 v{__APP_VERSION__} · {TAX_BASE_LABEL} 기준 세법</p>
        <p className="small">이 앱은 내 자산을 정리하고 퇴직 후 수령액을 가늠해 보는 도구예요. 투자 권유나 투자 자문이 아니고, 보여 주는 수익·손실은 과거 자료로 계산한 참고 정보예요. 세금은 실제 신청 전에 증권사·세무사에게 확인하세요.</p>
        <p className="small muted">내 데이터는 이 기기(와 내가 연결한 내 구글 드라이브)에만 있어요. 개발자 서버로 보내지 않아요.</p>
        <Disclaimer />
      </Card>
    </section>
  );
}
