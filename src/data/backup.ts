// 백업 파일 형식(JSON)과 자동 백업(최근 5개). 파일 모양 다루기는 순수 함수.
import type { AppData } from "../domain/types";
import { DEFAULT_PROFILE, emptyData } from "../domain/types";
import { convertV6 } from "../importers/v6Import";
import { db, readAll, type DundeunDB } from "./db";

export const BACKUP_APP = "dundeun-v7";
export const BACKUP_FORMAT = 1;     // 백업 파일 형식 번호. 바꾸면 parseBackup에 옮기는 코드를 더한다.
export const AUTO_BACKUP_KEEP = 5;

export interface BackupFile {
  app: typeof BACKUP_APP;
  format: number;
  exportedAt: string;
  data: AppData;
}

export function makeBackup(data: AppData, now = new Date()): BackupFile {
  return { app: BACKUP_APP, format: BACKUP_FORMAT, exportedAt: now.toISOString(), data };
}

export class BackupError extends Error {}

/** 백업 파일 글자 → 데이터. v7 백업과 v6 데이터 파일(pension_data.json) 둘 다 받는다. 잘못된 파일이면 BackupError. */
export function parseBackup(text: string): { data: AppData; source: "v7" | "v6"; exportedAt: string | null } {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    throw new BackupError("JSON 파일이 아니에요.");
  }
  if (!raw || typeof raw !== "object") throw new BackupError("백업 파일 모양이 아니에요.");
  const obj = raw as Record<string, unknown>;
  if (obj.app === BACKUP_APP) {
    if (typeof obj.format !== "number" || obj.format > BACKUP_FORMAT) {
      throw new BackupError("더 새 버전 앱에서 만든 백업이에요. 앱을 업데이트한 뒤 열어 주세요.");
    }
    return { data: normalize(obj.data), source: "v7", exportedAt: typeof obj.exportedAt === "string" ? obj.exportedAt : null };
  }
  if (Array.isArray(obj.accounts) && ("profile" in obj || "version" in obj)) {
    // 이전 파이썬판(v6) 데이터 파일
    return { data: convertV6(obj).data, source: "v6", exportedAt: typeof obj.updated_at === "string" ? obj.updated_at : null };
  }
  throw new BackupError("든든연금 백업 파일이 아니에요.");
}

/** 빠진 칸을 기본값으로 채워 안전한 AppData로 만든다. */
export function normalize(input: unknown): AppData {
  const base = emptyData();
  if (!input || typeof input !== "object") throw new BackupError("백업 안에 데이터가 없어요.");
  const d = input as Partial<AppData>;
  const arr = <T,>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);
  return {
    accounts: arr(d.accounts),
    holdings: arr(d.holdings).map((h) => ({ ...h, code: String(h.code ?? "") })),
    otherAssets: arr(d.otherAssets),
    cash: arr(d.cash),
    withdrawals: arr(d.withdrawals),
    snapshots: arr(d.snapshots),
    importProfiles: arr(d.importProfiles),
    profile: { ...DEFAULT_PROFILE, ...(d.profile ?? base.profile) },
  };
}

/** 요약(가져오기 미리보기용): 계좌·종목·기타 상품 수 */
export function summarize(data: AppData): { accounts: number; holdings: number; otherAssets: number; total: number } {
  const total = data.holdings.reduce((s, h) => s + h.qty * (h.curPrice || h.avgPrice), 0)
    + data.otherAssets.reduce((s, o) => s + o.amount, 0)
    + data.cash.reduce((s, c) => s + c.amount, 0);
  return { accounts: data.accounts.length, holdings: data.holdings.length, otherAssets: data.otherAssets.length, total: Math.round(total) };
}

/** 지금 데이터를 자동 백업하고 최근 5개만 남긴다. */
export async function autoBackup(reason: string, d: DundeunDB = db(), now = new Date()): Promise<void> {
  const data = await readAll(d);
  await d.autoBackups.add({ createdAt: now.toISOString(), reason, json: JSON.stringify(makeBackup(data, now)) });
  const count = await d.autoBackups.count();
  if (count > AUTO_BACKUP_KEEP) {
    const old = await d.autoBackups.orderBy("createdAt").limit(count - AUTO_BACKUP_KEEP).primaryKeys();
    await d.autoBackups.bulkDelete(old);
  }
}

/** 파일 이름: 든든연금_백업_20261201_2300.json */
export function backupFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `든든연금_백업_${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}.json`;
}
