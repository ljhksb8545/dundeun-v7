// 읽어 온 종목 줄과 지금 계좌를 비교(미리보기)하고 반영할 목록을 만든다. 순수 함수.
import type { Holding } from "../domain/types";
import type { EtfInfo } from "../domain/etf";
import { findByName, type SearchIndex } from "./etfSearch";
import { mergeSameCode } from "./normalize";
import type { ImportRow } from "./table";

export type DiffStatus = "new" | "changed" | "same" | "removed";
export interface DiffItem {
  key: string;
  code: string;
  name: string;
  status: DiffStatus;
  before: { qty: number; avgPrice: number } | null;
  after: { qty: number; avgPrice: number } | null;
}
export type ApplyMode = "replace" | "changedOnly";

/** 코드가 없는 줄은 이름으로 ETF 목록에서 찾아 코드·정식 이름을 채운다. 같은 코드는 합친다. */
export function resolveRows(rows: ImportRow[], index: SearchIndex | null, accountId: string, now = new Date().toISOString()): Holding[] {
  const list: Holding[] = rows.map((r) => {
    let code = r.code;
    let name = r.name;
    let etf: EtfInfo | undefined;
    if (index) {
      etf = code ? index.find((i) => i.etf.code === code)?.etf : findByName(index, name);
      if (etf) { code = etf.code; name = etf.name; }
    }
    return {
      id: "", accountId, code, name, qty: r.qty, avgPrice: Math.round(r.avgPrice),
      curPrice: r.curPrice ?? etf?.price ?? undefined, updatedAt: now,
    };
  });
  return mergeSameCode(list);
}

const keyOf = (h: Pick<Holding, "code" | "name">) => h.code || `name:${h.name}`;

/** 미리보기: 새 종목 / 수량·평단 바뀐 종목 / 같은 종목 / 엑셀에 없는(사라진) 종목 */
export function diffHoldings(current: Holding[], incoming: Holding[]): DiffItem[] {
  const cur = new Map(current.map((h) => [keyOf(h), h]));
  const out: DiffItem[] = [];
  for (const h of incoming) {
    const before = cur.get(keyOf(h));
    const after = { qty: h.qty, avgPrice: h.avgPrice };
    if (!before) out.push({ key: keyOf(h), code: h.code, name: h.name, status: "new", before: null, after });
    else {
      const same = before.qty === h.qty && Math.round(before.avgPrice) === Math.round(h.avgPrice);
      out.push({ key: keyOf(h), code: h.code, name: h.name, status: same ? "same" : "changed", before: { qty: before.qty, avgPrice: before.avgPrice }, after });
      cur.delete(keyOf(h));
    }
  }
  for (const h of cur.values()) out.push({ key: keyOf(h), code: h.code, name: h.name, status: "removed", before: { qty: h.qty, avgPrice: h.avgPrice }, after: null });
  return out;
}

/**
 * 반영할 계좌 종목 목록.
 * - replace(이 계좌 전체 바꾸기): 엑셀 내용이 그대로 계좌가 된다(사라진 종목은 지워짐).
 * - changedOnly(바뀐 것만 반영): 새 종목 추가 + 바뀐 종목 갱신, 엑셀에 없는 종목은 그대로 둔다(부분 캡처 대비).
 * 현재가는 엑셀 값이 있으면 그것, 없으면 기존 값을 유지한다.
 */
export function applyHoldings(current: Holding[], incoming: Holding[], mode: ApplyMode): Holding[] {
  const cur = new Map(current.map((h) => [keyOf(h), h]));
  const merged = new Map<string, Holding>();
  if (mode === "changedOnly") for (const [k, h] of cur) merged.set(k, h);
  for (const h of incoming) {
    const prev = cur.get(keyOf(h));
    merged.set(keyOf(h), { ...prev, ...h, id: `${h.accountId}:${keyOf(h)}`, curPrice: h.curPrice ?? prev?.curPrice, priceAsOf: h.curPrice ? h.updatedAt : prev?.priceAsOf });
  }
  return [...merged.values()];
}

export function countByStatus(items: DiffItem[]): Record<DiffStatus, number> {
  const c: Record<DiffStatus, number> = { new: 0, changed: 0, same: 0, removed: 0 };
  for (const i of items) c[i.status]++;
  return c;
}
