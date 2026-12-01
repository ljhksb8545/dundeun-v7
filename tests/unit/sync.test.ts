// S8 동기화 시험: 가짜 구글 드라이브(메모리)와 가짜 토큰. 진짜 네트워크·계정은 쓰지 않는다.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/sync/auth", () => ({
  syncConfigured: () => true, getToken: async () => ({ accessToken: "fake-token", expiresAt: Date.now() + 3600_000 }),
  disconnect: async () => undefined, forgetToken: () => undefined,
}));

import { DundeunDB, setDatabase, readAll } from "../../src/data/db";
import { makeSampleData } from "../../src/data/sample";
import { replaceAll } from "../../src/data/repo";
import { emptyData, type AppData } from "../../src/domain/types";
import { dataHash, decideSync, downloadRemote, findRemote, uploadRemote, SYNC_FILE } from "../../src/sync/drive";
import { readMeta, resolveConflict, syncNow, useSync, type SyncDeps } from "../../src/sync/engine";

/** 메모리 속 드라이브: files.list / alt=media / multipart 만들기·바꾸기만 흉내 */
function fakeDrive() {
  const files = new Map<string, { name: string; body: string; hash: string | null; modifiedTime: string; parents: string[] }>();
  let n = 0;
  const calls: string[] = [];
  const f = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    calls.push(`${method} ${url.split("?")[0]}`);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer fake-token");
    const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
    if (method === "GET" && url.includes("alt=media")) {
      const id = decodeURIComponent(url.split("/files/")[1].split("?")[0]);
      return new Response(files.get(id)!.body, { status: 200 });
    }
    if (method === "GET") {
      expect(url).toContain("spaces=appDataFolder");
      return json({ files: [...files.entries()].map(([id, v]) => ({ id, modifiedTime: v.modifiedTime, appProperties: v.hash ? { hash: v.hash } : undefined })) });
    }
    const boundary = /boundary=(\S+)/.exec((init.headers as Record<string, string>)["Content-Type"])![1];
    const parts = String(init.body).split(`--${boundary}`).slice(1, 3).map((p) => p.split("\r\n\r\n")[1].trim());
    const meta = JSON.parse(parts[0]);
    const id = method === "POST" ? `f${++n}` : decodeURIComponent(url.split("/files/")[1].split("?")[0]);
    const prev = files.get(id);
    files.set(id, { name: meta.name, body: parts[1], hash: meta.appProperties?.hash ?? null, modifiedTime: new Date().toISOString(), parents: meta.parents ?? prev?.parents ?? [] });
    return json({ id, modifiedTime: files.get(id)!.modifiedTime });
  }) as typeof fetch;
  return { f, files, calls };
}

let db: DundeunDB;
let k = 0;
beforeEach(async () => {
  db = new DundeunDB(`sync-${++k}`);
  setDatabase(db);
  localStorage.clear();
  useSync.setState({ status: "off", message: "", lastSyncAt: null, conflict: null });
});

const deps = (f: typeof fetch): SyncDeps => ({ fetch: f, token: async () => ({ accessToken: "fake-token" }), readAll: () => readAll(), replaceAll: (d, r) => replaceAll(d, r), now: () => new Date("2026-12-01T10:00:00Z") });
const withOneMore = (d: AppData, name: string): AppData => ({ ...d, accounts: [...d.accounts, { id: `x${name}`, name, type: "일반", order: 99 } as AppData["accounts"][number]] });

describe("결정 규칙", () => {
  it("경우별", () => {
    expect(decideSync("a", false, null, null)).toBe("upload");
    expect(decideSync("a", true, null, null)).toBe("same");
    expect(decideSync("a", false, "a", null)).toBe("same");
    expect(decideSync("e", true, "r", null)).toBe("download");       // 새 기기(비어 있음)
    expect(decideSync("a", false, "r", "a")).toBe("download");       // 이 기기 그대로, 드라이브만 바뀜
    expect(decideSync("b", false, "a", "a")).toBe("upload");         // 이 기기만 바뀜
    expect(decideSync("b", false, "r", "a")).toBe("conflict");       // 둘 다 바뀜
    expect(decideSync("b", false, "r", null)).toBe("conflict");      // 처음 연결인데 둘 다 데이터
  });
  it("지문은 순서와 상관없이 같다", () => {
    const d = makeSampleData();
    expect(dataHash({ ...d, holdings: [...d.holdings].reverse() })).toBe(dataHash(d));
    expect(dataHash(withOneMore(d, "새"))).not.toBe(dataHash(d));
  });
});

describe("드라이브 주고받기", () => {
  it("만들기 → 찾기 → 내려받기 → 바꾸기(같은 파일)", async () => {
    const { f, files } = fakeDrive();
    const data = makeSampleData();
    const up = await uploadRemote(f, "fake-token", data, null);
    expect(files.get(up.id)!.parents).toEqual(["appDataFolder"]);
    expect(files.get(up.id)!.name).toBe(SYNC_FILE);
    const found = await findRemote(f, "fake-token");
    expect(found?.hash).toBe(dataHash(data));
    expect(dataHash(await downloadRemote(f, "fake-token", found!.id))).toBe(dataHash(data));
    await uploadRemote(f, "fake-token", withOneMore(data, "둘"), found!.id);
    expect(files.size).toBe(1);
  });
  it("401이면 다시 연결 필요", async () => {
    const f = (async () => new Response("", { status: 401 })) as typeof fetch;
    await expect(findRemote(f, "fake-token")).rejects.toMatchObject({ status: 401 });
  });
});

describe("동기화 흐름(두 기기)", () => {
  it("PC가 올리고 → 새 휴대폰이 내려받고 → 휴대폰 변경이 PC로", async () => {
    const drive = fakeDrive();
    // PC
    const pc = new DundeunDB(`pc-${k}`); setDatabase(pc);
    await replaceAll(makeSampleData(), "시작");
    await syncNow(true, deps(drive.f));
    expect(useSync.getState().status).toBe("ok");
    expect(drive.files.size).toBe(1);
    const pcMeta = readMeta();
    // 새 휴대폰(빈 기기, 다른 저장소)
    localStorage.clear();
    const phone = new DundeunDB(`phone-${k}`); setDatabase(phone);
    await syncNow(true, deps(drive.f));
    expect(useSync.getState().message).toContain("다른 기기의 데이터로");
    expect(dataHash(await readAll(phone))).toBe(dataHash(await readAll(pc)));
    // 내려받기 전 자동 백업이 남는다
    expect(await phone.autoBackups.count()).toBeGreaterThan(0);
    // 휴대폰에서 바꾸고 동기화 → 올림
    await replaceAll(withOneMore(await readAll(phone), "휴대폰"), "변경");
    await syncNow(false, deps(drive.f));
    expect(useSync.getState().message).toContain("올렸어요");
    // PC로 돌아와 열면 내려받음
    localStorage.setItem("dundeun.sync", JSON.stringify(pcMeta)); setDatabase(pc);
    await syncNow(false, deps(drive.f));
    expect((await readAll(pc)).accounts.some((a) => a.name === "휴대폰")).toBe(true);
  });

  it("둘 다 바뀌면 묻고, 고른 쪽으로 맞춘다", async () => {
    const drive = fakeDrive();
    await replaceAll(makeSampleData(), "시작");
    await syncNow(true, deps(drive.f));
    const id = [...drive.files.keys()][0];
    await uploadRemote(drive.f, "fake-token", withOneMore(makeSampleData(), "다른기기"), id); // 다른 기기가 올림
    await replaceAll(withOneMore(await readAll(), "이기기"), "변경");                        // 이 기기도 바꿈
    await syncNow(false, deps(drive.f));
    expect(useSync.getState().status).toBe("conflict");
    await resolveConflict("remote", deps(drive.f));
    const now = await readAll();
    expect(now.accounts.some((a) => a.name === "다른기기")).toBe(true);
    expect(now.accounts.some((a) => a.name === "이기기")).toBe(false);
    // 바꾸기 전(이기기) 데이터는 자동 백업에 있다
    const backups = await db.autoBackups.toArray();
    expect(backups.some((b) => b.json.includes("이기기"))).toBe(true);
  });

  it("연결 안 했으면 열 때 아무것도 안 한다, 빈 기기·빈 드라이브면 올리지 않는다", async () => {
    const drive = fakeDrive();
    await syncNow(false, deps(drive.f));
    expect(drive.calls).toHaveLength(0);
    await replaceAll(emptyData(), "비움");
    await syncNow(true, deps(drive.f));
    expect(drive.files.size).toBe(0);
  });
});
