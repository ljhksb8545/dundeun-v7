// 표(행×칸 글자) → 보유 종목 줄. 엑셀·붙여넣기가 같이 쓴다. 순수 함수.
// 미래에셋 HTS 잔고 엑셀의 정확한 열 이름은 공개 자료로 확인하지 못해(2026-12-01 웹 검색),
// 여러 증권사 잔고 표 머리글을 넓게 받는 사전으로 찾는다. 못 찾으면 열 고르기 화면으로 넘긴다.
import type { ImportField } from "../domain/types";
import { normalizeCode, parseNumber } from "./normalize";

/** 머리글 사전: 앞에 있는 말일수록 먼저 고른다. 비교는 공백·괄호 뺀 글자로. */
export const HEADER_WORDS: Record<ImportField, string[]> = {
  name: ["종목명", "종목이름", "상품명", "종목", "펀드명", "이름"],
  code: ["종목코드", "단축코드", "상품코드", "코드", "표준코드", "isin"],
  qty: ["보유수량", "잔고수량", "보유잔고", "보유주수", "결제잔고", "잔고", "수량", "보유량"],
  avgPrice: ["평균매입가", "매입평균가", "평균단가", "매입단가", "평균가", "매입가", "평단가", "평단"],
  curPrice: ["현재가", "평가단가", "시세", "종가", "현재가격"],
  value: ["평가금액", "평가액", "평가금", "잔고평가금액", "평가"],
  cash: ["예수금", "주문가능현금", "출금가능금액", "현금"],
};
/** 수량으로 잘못 고르면 안 되는 말 */
const NOT_QTY = ["주문가능", "매도가능", "미체결", "신용", "금액", "평가", "가능"];
const TOTAL_WORDS = ["합계", "총계", "소계", "계좌합계", "총합"];

export const FIELD_LABEL: Record<ImportField, string> = {
  name: "종목명", code: "종목코드", qty: "보유 수량", avgPrice: "평균 단가", curPrice: "현재가", value: "평가금액", cash: "예수금",
};

const clean = (s: unknown) => String(s ?? "").replace(/[\s()[\]{}\-_.:·/]+/g, "").toLowerCase();

export type ColumnMap = Partial<Record<ImportField, number>>;
export interface ImportRow {
  code: string;      // 정규화한 코드(없으면 "")
  name: string;
  qty: number;
  avgPrice: number;
  curPrice: number | null;
  value: number | null; // 증권사 화면의 평가금액(확인용)
}
export interface TableResult {
  headerIndex: number;   // 머리글 줄 번호(못 찾으면 -1)
  columns: ColumnMap;
  rows: ImportRow[];
  cash: number | null;   // 예수금(표에 있으면)
  needsColumnPick: boolean;
  header: string[];      // 머리글 글자(열 고르기 화면용)
  signature: string;     // 머리글 서명(고른 열 설정을 기억할 때 키)
  skipped: string[];     // 건너뛴 줄 사유
}

/** 한 줄이 머리글인지 보고 열 번호를 고른다. */
export function matchHeader(cells: unknown[]): ColumnMap {
  const map: ColumnMap = {};
  const texts = cells.map(clean);
  for (const field of Object.keys(HEADER_WORDS) as ImportField[]) {
    for (const word of HEADER_WORDS[field]) {
      const w = clean(word);
      const idx = texts.findIndex((t, i) => {
        if (!t || Object.values(map).includes(i)) return false;
        if (field === "qty" && NOT_QTY.some((n) => t.includes(n))) return false;
        if (field === "name" && t.includes("코드")) return false;
        if (field === "value" && (t.includes("손익") || t.includes("수익률"))) return false;
        return t === w || (w.length >= 2 && t.includes(w));
      });
      if (idx >= 0) { map[field] = idx; break; }
    }
  }
  return map;
}

const isHeader = (m: ColumnMap) => (m.name !== undefined || m.code !== undefined) && m.qty !== undefined;

export function headerSignature(cells: unknown[]): string {
  return cells.map(clean).filter(Boolean).join("|");
}

/** 표 → 종목 줄. saved는 이 머리글 모양에 대해 사용자가 전에 고른 열 설정(있으면 그걸 쓴다). */
export function parseTable(table: unknown[][], saved?: (signature: string) => ColumnMap | undefined, forced?: { headerIndex: number; columns: ColumnMap }): TableResult {
  const rows = table.filter((r) => Array.isArray(r));
  let headerIndex = -1;
  let columns: ColumnMap = {};
  if (forced) {
    headerIndex = forced.headerIndex;
    columns = forced.columns;
  } else {
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const sig = headerSignature(rows[i]);
      const remembered = sig ? saved?.(sig) : undefined;
      if (remembered && isHeader(remembered)) { headerIndex = i; columns = remembered; break; }
      const m = matchHeader(rows[i]);
      if (isHeader(m)) { headerIndex = i; columns = m; break; }
    }
  }
  const header = headerIndex >= 0 ? rows[headerIndex].map((c) => String(c ?? "")) : (rows[0] ?? []).map((c) => String(c ?? ""));
  const signature = headerSignature(header);
  const cash = findCash(rows, headerIndex, columns);
  if (headerIndex < 0 || !isHeader(columns)) {
    return { headerIndex, columns, rows: [], cash, needsColumnPick: true, header, signature, skipped: [] };
  }
  const out: ImportRow[] = [];
  const skipped: string[] = [];
  for (let i = headerIndex + 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (f: ImportField) => (columns[f] === undefined ? undefined : r[columns[f]!]);
    const rawName = String(get("name") ?? "").trim();
    let code = normalizeCode(get("code"));
    if (!code && /^KR7[0-9A-Z]{6}/i.test(String(get("code") ?? ""))) code = normalizeCode(String(get("code")).slice(3, 9)); // 표준코드(ISIN)
    if (!rawName && !code) continue; // 빈 줄
    if (TOTAL_WORDS.some((w) => clean(rawName).startsWith(w))) { skipped.push(`${i + 1}행: 합계 줄`); continue; }
    const qty = parseNumber(get("qty"));
    if (qty === null || qty <= 0) { skipped.push(`${i + 1}행 '${rawName || code}': 수량이 없어요`); continue; }
    const value = parseNumber(get("value"));
    let avg = parseNumber(get("avgPrice"));
    const cur = parseNumber(get("curPrice"));
    if (avg === null) avg = 0;
    out.push({ code, name: rawName || code, qty, avgPrice: avg, curPrice: cur ?? (value !== null && qty ? Math.round(value / qty) : null), value });
  }
  return { headerIndex, columns, rows: out, cash, needsColumnPick: false, header, signature, skipped };
}

/** 예수금: 예수금 열이 있으면 첫 숫자, 아니면 '예수금' 글자 옆(오른쪽 또는 아래) 숫자. */
function findCash(rows: unknown[][], headerIndex: number, columns: ColumnMap): number | null {
  if (columns.cash !== undefined && headerIndex >= 0) {
    for (let i = headerIndex + 1; i < rows.length; i++) {
      const n = parseNumber(rows[i][columns.cash]);
      if (n !== null) return n;
    }
  }
  for (let i = 0; i < rows.length; i++) {
    for (let j = 0; j < rows[i].length; j++) {
      const t = clean(rows[i][j]);
      if (t === "예수금" || t === "예수금d+2" || t === "d+2예수금" || t === "주문가능현금") {
        const right = parseNumber(rows[i][j + 1]);
        if (right !== null) return right;
        const below = parseNumber(rows[i + 1]?.[j]);
        if (below !== null) return below;
      }
    }
  }
  return null;
}

/** 붙여넣은 글자 → 표. 탭이 있으면 탭으로, 없으면 두 칸 이상 공백으로 나눈다. */
export function textToTable(text: string): string[][] {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trimEnd()).filter((l) => l.trim());
  const useTab = lines.some((l) => l.includes("\t"));
  return lines.map((l) => (useTab ? l.split("\t") : l.trim().split(/\s{2,}/)).map((c) => c.trim()));
}
