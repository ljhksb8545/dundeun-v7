// 화면들이 같이 쓰는 계산 결과(데이터·시장 자료가 바뀔 때만 다시 계산).
import { useMemo } from "react";
import { principalGuard } from "../domain/guard";
import { positions, summarize } from "../domain/holdingsView";
import { afterTaxIncome, projectAccounts } from "../domain/income";
import { buildTodos } from "../domain/todos";
import type { AppData } from "../domain/types";
import { useApp, useAppData } from "./store";

export function useModel() {
  const data = useAppData();
  const etfMap = useApp((s) => s.etfMap);
  return useMemo(() => (data ? compute(data, etfMap) : null), [data, etfMap]);
}

export function compute(data: AppData, etfMap: ReturnType<typeof useApp.getState>["etfMap"], now = new Date()) {
  const pos = positions(data, etfMap);
  const summary = summarize(pos);
  const projections = projectAccounts(data, pos, now);
  const before = afterTaxIncome(data, projections, "before");
  const after = afterTaxIncome(data, projections, "after");
  const guard = principalGuard(data.snapshots);
  const stamps = [...data.holdings.map((h) => h.updatedAt), ...data.cash.map((c) => c.updatedAt), ...data.otherAssets.map((o) => o.updatedAt)];
  const lastUpdated = stamps.length ? new Date(stamps.sort().at(-1)!) : null;
  const todos = buildTodos(data, pos, now, lastUpdated);
  return { data, pos, summary, projections, before, after, guard, todos, lastUpdated, empty: data.holdings.length + data.otherAssets.length === 0 };
}
export type Model = NonNullable<ReturnType<typeof useModel>>;
