// 입력 정리 공통(순수 함수): 숫자 정리, 종목코드 정규화, 같은 종목 합치기.
import type { Holding } from "../domain/types";

/**
 * 숫자 정리: 쉼표·원·주·%·공백 제거, 음수 괄호 (1,234) → -1234, ▲▼ 표시, 유니코드 마이너스.
 * 숫자가 아니면 null.
 */
export function parseNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  let s = String(value).trim();
  if (!s || s === "-") return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  if (/^[▼↓]/.test(s)) { negative = true; s = s.slice(1); }
  s = s.replace(/^[▲↑+]/, "").replace(/[−–]/g, "-");
  s = s.replace(/[,\s원주%₩]/g, "");
  if (s.startsWith("-")) { negative = !negative; s = s.slice(1); }
  if (!/^\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? (negative ? -n : n) : null;
}

/**
 * 종목코드 정규화: 앞뒤 공백, 'A069500'의 A, '69500.0', 소문자(0008s0) → 대문자.
 * 숫자만 1~5자리면 앞을 0으로 채운다(엑셀이 0을 지운 경우). 영문이 섞인 신형 코드는 그대로.
 */
export function normalizeCode(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  let s = typeof raw === "number" ? String(Math.trunc(raw)) : String(raw);
  s = s.replace(/\s+/g, "").toUpperCase().replace(/^'/, "");
  if (!s) return "";
  const float = /^(\d+)\.0+$/.exec(s);
  if (float) s = float[1];
  const prefixed = /^A([0-9][0-9A-Z]{5})$/.exec(s);
  if (prefixed) s = prefixed[1];
  if (/^\d{1,6}$/.test(s)) return s.padStart(6, "0");
  return /^[0-9][0-9A-Z]{5}$/.test(s) ? s : "";
}

/** 같은 계좌 안 같은 종목코드 줄을 합친다: 수량 합, 평단 = 매입금액 합 ÷ 수량 합(원 단위 반올림). */
export function mergeSameCode(rows: Holding[]): Holding[] {
  const byKey = new Map<string, Holding>();
  for (const row of rows) {
    const key = `${row.accountId}:${row.code || `name:${row.name}`}`;
    const prev = byKey.get(key);
    if (!prev) { byKey.set(key, { ...row, id: key }); continue; }
    const qty = prev.qty + row.qty;
    const cost = prev.qty * prev.avgPrice + row.qty * row.avgPrice;
    byKey.set(key, {
      ...prev, qty, avgPrice: qty ? Math.round(cost / qty) : 0,
      curPrice: row.curPrice || prev.curPrice, priceAsOf: row.priceAsOf || prev.priceAsOf,
    });
  }
  return [...byKey.values()];
}
