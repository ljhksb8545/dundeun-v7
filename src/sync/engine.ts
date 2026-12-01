// 동기화 흐름: 열 때 내려받기 확인, 저장할 때 올리기, 둘 다 바뀌었으면 사용자에게 묻기.
// 덮어쓰기 전에는 언제나 자동 백업(replaceAll이 함). 네트워크·로그인·저장소는 deps로 넣어 시험한다.
import { create } from "zustand";
import { summarize } from "../data/backup";
import { readAll, replaceAll, isSampleMode, onDataChanged } from "../data/repo";
import type { AppData } from "../domain/types";
import { getToken, syncConfigured, disconnect, forgetToken } from "./auth";
import { dataHash, decideSync, downloadRemote, DriveError, findRemote, uploadRemote, type Fetch } from "./drive";

const META = "dundeun.sync";
export interface SyncMeta { connected: boolean; lastHash: string | null; lastSyncAt: string | null }
const emptyMeta: SyncMeta = { connected: false, lastHash: null, lastSyncAt: null };

export function readMeta(): SyncMeta {
  try { return { ...emptyMeta, ...JSON.parse(localStorage.getItem(META) ?? "{}") }; } catch { return { ...emptyMeta }; }
}
function writeMeta(m: SyncMeta): void {
  try { localStorage.setItem(META, JSON.stringify(m)); } catch { /* 저장 못 해도 다음에 다시 비교 */ }
}

export type SyncStatus = "unset" | "off" | "syncing" | "ok" | "needLogin" | "conflict" | "error";
export interface Conflict { local: AppData; remote: AppData; remoteId: string; remoteTime: string }

interface SyncState {
  status: SyncStatus;
  message: string;
  lastSyncAt: string | null;
  conflict: Conflict | null;
}
export const useSync = create<SyncState>(() => ({
  status: syncConfigured() ? (readMeta().connected ? "needLogin" : "off") : "unset",
  message: "",
  lastSyncAt: readMeta().lastSyncAt,
  conflict: null,
}));
const set = (p: Partial<SyncState>) => useSync.setState(p);

export interface SyncDeps {
  fetch: Fetch;
  token: (interactive: boolean) => Promise<{ accessToken: string } | null>;
  readAll: () => Promise<AppData>;
  replaceAll: (d: AppData, reason: string) => Promise<void>;
  now: () => Date;
}
const defaultDeps = (): SyncDeps => ({
  fetch: (...a) => fetch(...a), token: getToken, readAll: () => readAll(), replaceAll: (d, r) => replaceAll(d, r), now: () => new Date(),
});

const isEmpty = (d: AppData) => d.accounts.length + d.holdings.length + d.otherAssets.length === 0;

let running: Promise<void> | null = null;

/** 지금 동기화. interactive=true는 단추 누름(로그인 창 허용). */
export function syncNow(interactive = false, deps: SyncDeps = defaultDeps()): Promise<void> {
  if (isSampleMode()) return Promise.resolve();
  running ??= run(interactive, deps).finally(() => { running = null; });
  return running;
}

async function run(interactive: boolean, deps: SyncDeps): Promise<void> {
  if (!syncConfigured()) { set({ status: "unset" }); return; }
  const meta = readMeta();
  if (!meta.connected && !interactive) { set({ status: "off" }); return; }
  set({ status: "syncing", message: "" });
  try {
    const t = await deps.token(interactive);
    if (!t) { set({ status: "needLogin", message: "구글 연결이 필요해요." }); return; }
    if (!meta.connected) writeMeta({ ...meta, connected: true });
    const local = await deps.readAll();
    const localHash = dataHash(local);
    const remote = await findRemote(deps.fetch, t.accessToken);
    // 드라이브 파일에 지문이 없으면(다른 도구가 만든 경우) 내려받아 계산
    let remoteData: AppData | null = null;
    let remoteHash = remote?.hash ?? null;
    if (remote && !remoteHash) { remoteData = await downloadRemote(deps.fetch, t.accessToken, remote.id); remoteHash = dataHash(remoteData); }
    const decision = decideSync(localHash, isEmpty(local), remoteHash, readMeta().lastHash);
    const done = (hash: string, msg: string) => {
      const at = deps.now().toISOString();
      writeMeta({ connected: true, lastHash: hash, lastSyncAt: at });
      set({ status: "ok", message: msg, lastSyncAt: at, conflict: null });
    };
    if (decision === "same") return done(localHash, "같은 데이터예요.");
    if (decision === "upload") {
      const up = await uploadRemote(deps.fetch, t.accessToken, local, remote?.id ?? null, deps.now());
      return done(up.hash ?? localHash, "드라이브에 올렸어요.");
    }
    remoteData ??= await downloadRemote(deps.fetch, t.accessToken, remote!.id);
    if (decision === "download") {
      const h = dataHash(remoteData);
      writeMeta({ ...readMeta(), lastHash: h }); // replaceAll 뒤 저장 알림이 다시 올리지 않게 먼저 적는다
      await deps.replaceAll(remoteData, "드라이브에서 내려받기");
      return done(h, "다른 기기의 데이터로 바꿨어요(바꾸기 전 자동 백업 있음).");
    }
    set({ status: "conflict", message: "이 기기와 드라이브 둘 다 바뀌었어요. 어느 쪽을 쓸지 골라 주세요.", conflict: { local, remote: remoteData, remoteId: remote!.id, remoteTime: remote!.modifiedTime } });
  } catch (e) {
    if (e instanceof DriveError && e.status === 401) { forgetToken(); set({ status: "needLogin", message: e.message }); return; }
    set({ status: "error", message: e instanceof DriveError ? e.message : "동기화하지 못했어요. 인터넷 연결을 확인해 주세요." });
  }
}

/** 충돌 해결: "local"(이 기기 것을 드라이브에) / "remote"(드라이브 것을 이 기기에, 자동 백업 뒤) */
export async function resolveConflict(choice: "local" | "remote", deps: SyncDeps = defaultDeps()): Promise<void> {
  const c = useSync.getState().conflict;
  if (!c) return;
  set({ status: "syncing" });
  try {
    const t = await deps.token(true);
    if (!t) { set({ status: "needLogin" }); return; }
    let hash: string;
    if (choice === "local") {
      hash = (await uploadRemote(deps.fetch, t.accessToken, c.local, c.remoteId, deps.now())).hash ?? dataHash(c.local);
    } else {
      hash = dataHash(c.remote);
      writeMeta({ ...readMeta(), lastHash: hash });
      await deps.replaceAll(c.remote, "드라이브 것으로 바꾸기");
    }
    const at = deps.now().toISOString();
    writeMeta({ connected: true, lastHash: hash, lastSyncAt: at });
    set({ status: "ok", message: choice === "local" ? "이 기기 데이터를 드라이브에 올렸어요." : "드라이브 데이터로 바꿨어요(바꾸기 전 자동 백업 있음).", lastSyncAt: at, conflict: null });
  } catch {
    set({ status: "error", message: "동기화하지 못했어요. 다시 해 주세요." });
  }
}

/** 연결 끊기(이 기기 데이터는 그대로, 드라이브 파일도 그대로) */
export async function disconnectSync(): Promise<void> {
  await disconnect().catch(() => undefined);
  writeMeta({ ...emptyMeta });
  set({ status: syncConfigured() ? "off" : "unset", message: "연결을 끊었어요.", lastSyncAt: null, conflict: null });
}

/** 앱 시작 때 한 번: 연결돼 있으면 열 때 확인 + 저장할 때마다 올리기 */
export function startSync(): () => void {
  if (!syncConfigured()) return () => undefined;
  if (readMeta().connected) void syncNow(false);
  return onDataChanged(() => { if (readMeta().connected) void syncNow(false); });
}

export const conflictSummary = (d: AppData) => summarize(d);
