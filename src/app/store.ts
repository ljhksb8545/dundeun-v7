// 앱 상태(작은 store): 시장 데이터, 검색 색인, 샘플 모드. 내 데이터는 Dexie에서 바로 읽는다(useAppData).
import { useLiveQuery } from "dexie-react-hooks";
import { create } from "zustand";
import { db, DundeunDB, readAll, setDatabase } from "../data/db";
import { loadMarket, type MarketState } from "../data/market";
import { setSampleMode } from "../data/repo";
import { makeSampleData } from "../data/sample";
import { writeAll } from "../data/db";
import { toEtfMap, type EtfMap } from "../domain/holdingsView";
import type { AppData } from "../domain/types";
import { buildIndex, type SearchIndex } from "../importers/etfSearch";

const realDb = db(); // 내 데이터 DB(db.ts가 만든 것)
let sampleDb: DundeunDB | null = null;

interface AppState {
  market: MarketState;
  etfMap: EtfMap;
  index: SearchIndex;
  marketLoaded: boolean;
  sample: boolean;
  dbVersion: number;          // DB를 바꾸면(샘플 켜고 끄기) 화면이 다시 읽게 한다
  refreshMarket: () => Promise<void>;
  enterSample: () => Promise<void>;
  exitSample: () => Promise<void>;
}

const emptyMarket: MarketState = { meta: null, etfs: [], rates: null, offline: false, asOf: null };

export const useApp = create<AppState>((set, get) => ({
  market: emptyMarket,
  etfMap: new Map(),
  index: [],
  marketLoaded: false,
  sample: false,
  dbVersion: 0,
  refreshMarket: async () => {
    const market = await loadMarket();
    set({ market, etfMap: toEtfMap(market.etfs), index: buildIndex(market.etfs), marketLoaded: true });
  },
  /** 샘플 보기: 따로 만든 샘플 DB로 바꾼다(내 데이터는 그대로, 샘플은 저장·백업·동기화 안 함) */
  enterSample: async () => {
    sampleDb = new DundeunDB("dundeun-sample");
    await writeAll(makeSampleData(get().market.etfs), sampleDb);
    setDatabase(sampleDb);
    setSampleMode(true);
    set({ sample: true, dbVersion: get().dbVersion + 1 });
  },
  exitSample: async () => {
    setDatabase(realDb);
    setSampleMode(false);
    if (sampleDb) { await sampleDb.delete(); sampleDb = null; }
    set({ sample: false, dbVersion: get().dbVersion + 1 });
  },
}));

/** 지금 데이터(내 데이터 또는 샘플). 바뀌면 화면이 자동으로 다시 그려진다. */
export function useAppData(): AppData | undefined {
  const dbVersion = useApp((s) => s.dbVersion);
  return useLiveQuery(() => readAll(), [dbVersion]);
}
