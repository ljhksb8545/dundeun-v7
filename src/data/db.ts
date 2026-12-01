// IndexedDB(Dexie) 저장소. 내 데이터는 "dundeun", 샘플은 저장하지 않는 별도 메모리 DB.
import Dexie, { type Table } from "dexie";
import type { Account, AppData, Cash, Holding, ImportProfile, OtherAsset, Profile, Snapshot, Withdrawal } from "../domain/types";
import { DEFAULT_PROFILE } from "../domain/types";

export interface SettingRow { key: string; value: unknown }
export interface AutoBackupRow { id?: number; createdAt: string; reason: string; json: string }

export class DundeunDB extends Dexie {
  accounts!: Table<Account, string>;
  holdings!: Table<Holding, string>;
  otherAssets!: Table<OtherAsset, string>;
  cash!: Table<Cash, string>;
  withdrawals!: Table<Withdrawal, string>;
  snapshots!: Table<Snapshot, string>;
  settings!: Table<SettingRow, string>;
  importProfiles!: Table<ImportProfile, string>;
  autoBackups!: Table<AutoBackupRow, number>;

  constructor(name = "dundeun") {
    super(name);
    // 저장 형식 버전 1. 형식을 바꾸면 version(2)를 더하고 upgrade를 쓴다.
    this.version(1).stores({
      accounts: "id, order",
      holdings: "id, accountId, code",
      otherAssets: "id, accountId",
      cash: "accountId",
      withdrawals: "id, accountId",
      snapshots: "id, accountId, month",
      settings: "key",
      importProfiles: "id",
      autoBackups: "++id, createdAt",
    });
  }
}

let current: DundeunDB = new DundeunDB();
export const db = (): DundeunDB => current;

/** 시험·샘플 모드에서 다른 DB로 바꾼다. */
export function setDatabase(next: DundeunDB): void {
  current = next;
}

export async function readProfile(d: DundeunDB = db()): Promise<Profile> {
  const row = await d.settings.get("profile");
  return { ...DEFAULT_PROFILE, ...((row?.value as Partial<Profile>) ?? {}) };
}

/** DB 전체를 AppData 한 덩어리로 읽는다(백업·동기화·계산용). */
export async function readAll(d: DundeunDB = db()): Promise<AppData> {
  const [accounts, holdings, otherAssets, cash, withdrawals, snapshots, importProfiles, profile] = await Promise.all([
    d.accounts.orderBy("order").toArray(), d.holdings.toArray(), d.otherAssets.toArray(), d.cash.toArray(),
    d.withdrawals.toArray(), d.snapshots.toArray(), d.importProfiles.toArray(), readProfile(d),
  ]);
  return { accounts, holdings, otherAssets, cash, withdrawals, snapshots, importProfiles, profile };
}

/** AppData로 DB 전체를 바꾼다(복원·가져오기·동기화 받기). 한 번에(트랜잭션) 처리한다. */
export async function writeAll(data: AppData, d: DundeunDB = db()): Promise<void> {
  await d.transaction("rw", [d.accounts, d.holdings, d.otherAssets, d.cash, d.withdrawals, d.snapshots, d.importProfiles, d.settings], async () => {
    await Promise.all([d.accounts.clear(), d.holdings.clear(), d.otherAssets.clear(), d.cash.clear(), d.withdrawals.clear(), d.snapshots.clear(), d.importProfiles.clear()]);
    await d.accounts.bulkPut(data.accounts);
    await d.holdings.bulkPut(data.holdings);
    await d.otherAssets.bulkPut(data.otherAssets);
    await d.cash.bulkPut(data.cash);
    await d.withdrawals.bulkPut(data.withdrawals);
    await d.snapshots.bulkPut(data.snapshots);
    await d.importProfiles.bulkPut(data.importProfiles);
    await d.settings.put({ key: "profile", value: data.profile });
  });
}
