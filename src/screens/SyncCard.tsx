// 기기끼리 동기화(구글 드라이브 앱 전용 숨은 폴더). 클라이언트 ID가 없으면 "설정 전".
import { useState } from "react";
import { man } from "../app/format";
import { Card, Sheet } from "../components/ui";
import type { AppData } from "../domain/types";
import { conflictSummary, disconnectSync, resolveConflict, syncNow, useSync } from "../sync/engine";

const STATUS_TEXT = {
  unset: "설정 전이에요. 앱을 만든 쪽에서 구글 클라이언트 ID를 넣어야 켤 수 있어요.",
  off: "연결하면 휴대폰·PC가 같은 데이터를 써요. 데이터는 내 구글 드라이브의 앱 전용 숨은 폴더에만 저장돼요.",
  syncing: "드라이브와 맞추는 중이에요…",
  ok: "연결돼 있어요. 저장할 때마다 드라이브에 올려요.",
  needLogin: "구글 연결이 끝났어요. 다시 연결해 주세요.",
  conflict: "이 기기와 드라이브 둘 다 바뀌었어요.",
  error: "동기화하지 못했어요.",
} as const;

/** ISO 시각 → "2026-12-01 23:40"(현지 시각) */
function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function Side({ title, data, time }: { title: string; data: AppData; time: string }) {
  const s = conflictSummary(data);
  return (
    <div className="card" style={{ padding: 12 }}>
      <strong>{title}</strong>
      <p className="small" style={{ margin: "6px 0 0" }}>{time}<br />계좌 {s.accounts}개 · 종목 {s.holdings}개 · 총 {man(s.total)}</p>
    </div>
  );
}

export default function SyncCard() {
  const { status, message, lastSyncAt, conflict } = useSync();
  const [busy, setBusy] = useState(false);
  const act = (fn: () => Promise<void>) => { setBusy(true); void fn().finally(() => setBusy(false)); };
  const connected = status === "ok" || status === "syncing" || status === "conflict" || status === "error";
  return (
    <Card title="기기끼리 동기화(구글 드라이브)" testId="sync-card">
      <p className="lead" data-testid="sync-status">{STATUS_TEXT[status]}</p>
      {message && status !== "syncing" && <p className="small muted" role="status">{message}</p>}
      {lastSyncAt && <p className="small muted">마지막 동기화: {when(lastSyncAt)}</p>}
      {status !== "unset" && (
        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          {!connected
            ? <button type="button" className="btn primary" disabled={busy} onClick={() => act(() => syncNow(true))} data-testid="sync-connect">{status === "needLogin" ? "다시 연결" : "구글로 연결"}</button>
            : <button type="button" className="btn" disabled={busy || status === "syncing"} onClick={() => act(() => syncNow(true))}>지금 동기화</button>}
          {(connected || status === "needLogin") && <button type="button" className="btn link" disabled={busy} onClick={() => act(disconnectSync)}>연결 끊기</button>}
        </div>
      )}
      {conflict && (
        <Sheet title="어느 쪽 데이터를 쓸까요?" testId="sync-conflict" onClose={() => useSync.setState({ conflict: null, status: "ok" })}>
          <p className="lead">이 기기와 드라이브(다른 기기) 둘 다 바뀌었어요. 바꾸기 전 데이터는 이 기기 자동 백업에 남아요.</p>
          <div className="grid-2" style={{ gap: 8 }}>
            <Side title="이 기기" data={conflict.local} time="지금 이 기기" />
            <Side title="드라이브" data={conflict.remote} time={`${when(conflict.remoteTime)} 저장`} />
          </div>
          <div className="stack" style={{ marginTop: 12 }}>
            <button type="button" className="btn primary" disabled={busy} onClick={() => act(() => resolveConflict("local"))} data-testid="keep-local">이 기기 것 쓰기(드라이브에 올림)</button>
            <button type="button" className="btn" disabled={busy} onClick={() => act(() => resolveConflict("remote"))} data-testid="keep-remote">드라이브 것 쓰기(이 기기를 바꿈)</button>
          </div>
        </Sheet>
      )}
    </Card>
  );
}
