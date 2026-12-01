// 데이터 바꾸기 함수 모음. 바꿀 때마다 자동 백업(잠깐 모아서 한 번)과 동기화 알림을 보낸다.
import type { Account, AccountType, AppData, Cash, Holding, OtherAsset, Profile, Snapshot, Withdrawal } from "../domain/types";
import { autoBackup } from "./backup";
import { db, readAll, readProfile, writeAll, type DundeunDB } from "./db";

type Listener = () => void;
const listeners = new Set<Listener>();
let backupTimer: ReturnType<typeof setTimeout> | null = null;
let sampleMode = false;

/** 샘플 모드에서는 자동 백업·동기화를 하지 않는다(샘플은 저장하지 않음). */
export function setSampleMode(on: boolean): void { sampleMode = on; }
export function isSampleMode(): boolean { return sampleMode; }

/** 저장할 때마다 불릴 함수(동기화 등)를 등록한다. */
export function onDataChanged(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 변경 뒤 처리: 1.5초 안 변경은 모아서 자동 백업 한 번 + 등록된 함수 호출. */
export function afterChange(reason: string, delayMs = 1500): void {
  if (sampleMode) return;
  if (backupTimer) clearTimeout(backupTimer);
  backupTimer = setTimeout(() => {
    backupTimer = null;
    autoBackup(reason).catch((e) => console.error("자동 백업 실패", e));
    listeners.forEach((fn) => fn());
  }, delayMs);
}

/** 시험용: 기다리지 않고 바로 자동 백업 */
export async function flushChanges(reason = "변경"): Promise<void> {
  if (backupTimer) { clearTimeout(backupTimer); backupTimer = null; }
  if (!sampleMode) await autoBackup(reason);
  listeners.forEach((fn) => fn());
}

const nowIso = () => new Date().toISOString();
const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random()}`).replace(/-/g, "").slice(0, 12);

// ── 계좌 ─────────────────────────────────────────────────────────────

export async function addAccount(name: string, type: AccountType, d: DundeunDB = db()): Promise<Account> {
  const order = (await d.accounts.count());
  const account: Account = { id: newId(), name: name.trim() || type, type, order, createdAt: nowIso() };
  await d.accounts.put(account);
  afterChange("계좌 추가");
  return account;
}

export async function renameAccount(id: string, name: string, d: DundeunDB = db()): Promise<void> {
  await d.accounts.update(id, { name: name.trim() });
  afterChange("계좌 이름 변경");
}

export async function deleteAccount(id: string, d: DundeunDB = db()): Promise<void> {
  await d.transaction("rw", [d.accounts, d.holdings, d.otherAssets, d.cash, d.withdrawals, d.snapshots], async () => {
    await d.accounts.delete(id);
    await d.holdings.where("accountId").equals(id).delete();
    await d.otherAssets.where("accountId").equals(id).delete();
    await d.cash.delete(id);
    await d.withdrawals.where("accountId").equals(id).delete();
    await d.snapshots.where("accountId").equals(id).delete();
  });
  afterChange("계좌 삭제");
}

// ── 종목·기타 상품·예수금·정기 인출 ───────────────────────────────────

export async function saveHolding(h: Omit<Holding, "id" | "updatedAt">, d: DundeunDB = db()): Promise<void> {
  const id = `${h.accountId}:${h.code || `name:${h.name}`}`;
  await d.holdings.put({ ...h, id, updatedAt: nowIso() });
  await recordSnapshot(h.accountId, d);
  afterChange("종목 저장");
}

/** 종목을 다른 계좌로 옮긴다(같은 종목이 있으면 합친다). */
export async function moveHolding(id: string, toAccountId: string, d: DundeunDB = db()): Promise<void> {
  const h = await d.holdings.get(id);
  if (!h || h.accountId === toAccountId) return;
  const targetId = `${toAccountId}:${h.code || `name:${h.name}`}`;
  const target = await d.holdings.get(targetId);
  const qty = (target?.qty ?? 0) + h.qty;
  const avg = qty ? Math.round(((target?.qty ?? 0) * (target?.avgPrice ?? 0) + h.qty * h.avgPrice) / qty) : 0;
  await d.transaction("rw", d.holdings, async () => {
    await d.holdings.delete(id);
    await d.holdings.put({ ...h, ...target, id: targetId, accountId: toAccountId, qty, avgPrice: avg, curPrice: h.curPrice ?? target?.curPrice, updatedAt: nowIso() });
  });
  await recordSnapshot(h.accountId, d);
  await recordSnapshot(toAccountId, d);
  afterChange("종목 이동");
}

export async function deleteHolding(id: string, d: DundeunDB = db()): Promise<void> {
  const h = await d.holdings.get(id);
  await d.holdings.delete(id);
  if (h) await recordSnapshot(h.accountId, d);
  afterChange("종목 삭제");
}

export async function saveOtherAsset(o: Omit<OtherAsset, "id" | "updatedAt"> & { id?: string }, d: DundeunDB = db()): Promise<void> {
  await d.otherAssets.put({ ...o, id: o.id || `${o.accountId}:o:${newId()}`, updatedAt: nowIso() });
  await recordSnapshot(o.accountId, d);
  afterChange("기타 상품 저장");
}

export async function deleteOtherAsset(id: string, d: DundeunDB = db()): Promise<void> {
  const o = await d.otherAssets.get(id);
  await d.otherAssets.delete(id);
  if (o) await recordSnapshot(o.accountId, d);
  afterChange("기타 상품 삭제");
}

export async function setCash(accountId: string, amount: number, d: DundeunDB = db()): Promise<void> {
  const row: Cash = { accountId, amount: Math.max(0, amount), updatedAt: nowIso() };
  await d.cash.put(row);
  await recordSnapshot(accountId, d);
  afterChange("예수금 저장");
}

export async function saveWithdrawal(w: Omit<Withdrawal, "id"> & { id?: string }, d: DundeunDB = db()): Promise<void> {
  await d.withdrawals.put({ ...w, id: w.id || newId() });
  afterChange("정기 인출 저장");
}

export async function deleteWithdrawal(id: string, d: DundeunDB = db()): Promise<void> {
  await d.withdrawals.delete(id);
  afterChange("정기 인출 삭제");
}

export async function saveProfile(patch: Partial<Profile>, d: DundeunDB = db()): Promise<void> {
  const profile = await readProfile(d);
  await d.settings.put({ key: "profile", value: { ...profile, ...patch } });
  afterChange("설정 저장");
}

/** 같은 달에 입금(+)·인출(-)한 금액을 기록한다(원금 지킴이 보정용). */
export async function addInflow(accountId: string, amount: number, month = monthOf(new Date()), d: DundeunDB = db()): Promise<void> {
  const id = `${accountId}:${month}`;
  const prev = await d.snapshots.get(id);
  const value = prev?.value ?? (await accountValue(accountId, d));
  await d.snapshots.put({ id, accountId, month, value, inflow: (prev?.inflow ?? 0) + amount, recordedAt: nowIso() });
  afterChange("입출금 기록");
}

// ── 월별 기록(원금 지킴이) ─────────────────────────────────────────────

export function monthOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** 계좌 총평가액 = 종목(현재가, 없으면 평단) + 기타 상품 + 예수금. 순수 함수. */
export function computeAccountValue(holdings: Holding[], others: OtherAsset[], cash: number): number {
  const h = holdings.reduce((s, x) => s + x.qty * (x.curPrice || x.avgPrice), 0);
  const o = others.reduce((s, x) => s + x.amount, 0);
  return Math.round(h + o + cash);
}

export async function accountValue(accountId: string, d: DundeunDB = db()): Promise<number> {
  const [holdings, others, cash] = await Promise.all([
    d.holdings.where("accountId").equals(accountId).toArray(),
    d.otherAssets.where("accountId").equals(accountId).toArray(),
    d.cash.get(accountId),
  ]);
  return computeAccountValue(holdings, others, cash?.amount ?? 0);
}

/** 이 달의 계좌 평가액을 기록(같은 달이면 마지막 값으로 바꾼다, 입출금 기록은 유지). */
export async function recordSnapshot(accountId: string, d: DundeunDB = db(), now = new Date()): Promise<Snapshot> {
  const month = monthOf(now);
  const id = `${accountId}:${month}`;
  const prev = await d.snapshots.get(id);
  const snap: Snapshot = { id, accountId, month, value: await accountValue(accountId, d), inflow: prev?.inflow ?? 0, recordedAt: now.toISOString() };
  await d.snapshots.put(snap);
  return snap;
}

// ── 전체 바꾸기(복원·가져오기) ─────────────────────────────────────────

/** 덮어쓰기 전에 지금 데이터를 자동 백업한 뒤 전체를 바꾼다. */
export async function replaceAll(data: AppData, reason: string, d: DundeunDB = db()): Promise<void> {
  if (!sampleMode) await autoBackup(`${reason} 전`, d);
  await writeAll(data, d);
  afterChange(reason);
}

export { readAll };

// ── 가져오기 반영(엑셀·붙여넣기·사진·수동) ─────────────────────────────

/** 미리보기에서 고른 결과(그 계좌의 새 종목 목록)를 저장하고, 예수금·이 달 평가액 기록을 남긴다. */
export async function applyImportToAccount(accountId: string, holdings: Holding[], cash: number | null, d: DundeunDB = db()): Promise<Snapshot> {
  await d.transaction("rw", [d.holdings, d.cash], async () => {
    await d.holdings.where("accountId").equals(accountId).delete();
    await d.holdings.bulkPut(holdings.map((h) => ({ ...h, accountId, id: `${accountId}:${h.code || `name:${h.name}`}` })));
    if (cash !== null) await d.cash.put({ accountId, amount: Math.max(0, cash), updatedAt: nowIso() });
  });
  const snap = await recordSnapshot(accountId, d);
  afterChange("가져오기 반영");
  return snap;
}

/** 엑셀 열 설정을 머리글 모양별로 기억한다. */
export async function saveImportProfile(signature: string, columns: Record<string, number>, d: DundeunDB = db()): Promise<void> {
  await d.importProfiles.put({ id: signature, columns, savedAt: nowIso() });
  afterChange("엑셀 열 설정");
}
