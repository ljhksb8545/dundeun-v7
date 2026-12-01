// 구글 드라이브 appDataFolder 동기화. 앱만 보는 숨은 폴더에 백업 파일 하나(dundeun-v7.json)를 둔다.
// 네트워크(fetch)는 밖에서 넣어 시험에서 가짜로 바꾼다. 결정 규칙(decideSync)은 순수 함수.
// 근거: Drive API 앱 데이터 폴더 안내(drive.appdata 범위, parents=["appDataFolder"], multipart 업로드)
//   https://developers.google.com/workspace/drive/api/guides/appdata (2026-12-01 확인)
import { makeBackup, parseBackup } from "../data/backup";
import type { AppData } from "../domain/types";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
export const SYNC_FILE = "dundeun-v7.json";
const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

export type Fetch = typeof fetch;

export interface RemoteFile { id: string; modifiedTime: string; hash: string | null }

/** 데이터 지문(같은 데이터면 같은 값). 기기마다 순서가 같도록 id로 정렬한 뒤 FNV-1a. */
export function dataHash(data: AppData): string {
  const sortById = <T extends { id?: string | number }>(a: T[]) => [...a].sort((x, y) => String(x.id).localeCompare(String(y.id)));
  const canon = {
    profile: data.profile,
    accounts: sortById(data.accounts), holdings: sortById(data.holdings), otherAssets: sortById(data.otherAssets),
    cash: [...data.cash].sort((a, b) => a.accountId.localeCompare(b.accountId)),
    withdrawals: sortById(data.withdrawals), snapshots: sortById(data.snapshots as { id?: string }[]),
  };
  const s = JSON.stringify(canon);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, "0") + s.length.toString(16);
}

export type SyncDecision = "same" | "upload" | "download" | "conflict";

/**
 * 무엇을 할지 정한다.
 * - 드라이브에 파일이 없으면 올리기(이 기기가 비어 있으면 아무것도 안 함)
 * - 지문이 같으면 그대로
 * - 마지막 동기화 뒤 이 기기만 바뀌었으면 올리기, 드라이브만 바뀌었으면 내려받기
 * - 둘 다 바뀌었으면(또는 처음 연결인데 둘 다 데이터가 있으면) 사용자에게 묻기
 */
export function decideSync(localHash: string, localEmpty: boolean, remoteHash: string | null, lastHash: string | null): SyncDecision {
  if (remoteHash === null) return localEmpty ? "same" : "upload";
  if (localHash === remoteHash) return "same";
  if (localEmpty && lastHash === null) return "download";
  if (lastHash !== null && localHash === lastHash) return "download";
  if (lastHash !== null && remoteHash === lastHash) return "upload";
  return "conflict";
}

export class DriveError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.name = "DriveError"; this.status = status; }
}

async function call(f: Fetch, token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const res = await f(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new DriveError(res.status === 401 ? "구글 연결이 끝났어요. 다시 연결해 주세요." : "드라이브와 주고받지 못했어요.", res.status);
  return res;
}

/** 앱 폴더의 동기화 파일 찾기(없으면 null) */
export async function findRemote(f: Fetch, token: string): Promise<RemoteFile | null> {
  const q = encodeURIComponent(`name='${SYNC_FILE}' and trashed=false`);
  const res = await call(f, token, `${API}?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime,appProperties)&orderBy=modifiedTime desc&pageSize=10`);
  const body = (await res.json()) as { files?: { id: string; modifiedTime: string; appProperties?: Record<string, string> }[] };
  const file = body.files?.[0];
  return file ? { id: file.id, modifiedTime: file.modifiedTime, hash: file.appProperties?.hash ?? null } : null;
}

/** 내려받기 → 데이터 */
export async function downloadRemote(f: Fetch, token: string, id: string): Promise<AppData> {
  const res = await call(f, token, `${API}/${encodeURIComponent(id)}?alt=media`);
  return parseBackup(await res.text()).data;
}

/** 올리기(파일이 있으면 내용 바꾸기, 없으면 만들기). 지문은 appProperties.hash에 둔다. */
export async function uploadRemote(f: Fetch, token: string, data: AppData, existingId: string | null, now = new Date()): Promise<RemoteFile> {
  const hash = dataHash(data);
  const meta: Record<string, unknown> = { name: SYNC_FILE, mimeType: "application/json", appProperties: { hash } };
  if (!existingId) meta.parents = ["appDataFolder"];
  const boundary = `dundeun${now.getTime()}`;
  const body = [
    `--${boundary}`, "Content-Type: application/json; charset=UTF-8", "", JSON.stringify(meta),
    `--${boundary}`, "Content-Type: application/json; charset=UTF-8", "", JSON.stringify(makeBackup(data, now)),
    `--${boundary}--`, "",
  ].join("\r\n");
  const url = existingId
    ? `${UPLOAD}/${encodeURIComponent(existingId)}?uploadType=multipart&fields=id,modifiedTime`
    : `${UPLOAD}?uploadType=multipart&fields=id,modifiedTime`;
  const res = await call(f, token, url, { method: existingId ? "PATCH" : "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body });
  const out = (await res.json()) as { id: string; modifiedTime: string };
  return { id: out.id, modifiedTime: out.modifiedTime, hash };
}
