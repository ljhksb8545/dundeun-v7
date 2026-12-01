// 엑셀(.xlsx/.xls/.csv) → 표 → 종목 줄. SheetJS로 읽고 table.ts로 정리한다.
import * as XLSX from "xlsx";
import { parseTable, type ColumnMap, type TableResult } from "./table";

/** 파일 내용(ArrayBuffer) → 가장 그럴듯한 시트의 결과. CSV는 한글 깨짐을 막으려고 UTF-8/CP949를 모두 시도. */
export function readWorkbook(buf: ArrayBuffer, fileName = ""): unknown[][][] {
  const isCsv = /\.csv$/i.test(fileName);
  let wb: XLSX.WorkBook;
  if (isCsv) {
    const bytes = new Uint8Array(buf);
    let text = new TextDecoder("utf-8").decode(bytes);
    if (text.includes("�")) text = new TextDecoder("euc-kr").decode(bytes); // 증권사 CSV는 CP949가 많다
    wb = XLSX.read(text, { type: "string", raw: true });
  } else {
    wb = XLSX.read(buf, { type: "array" });
  }
  return wb.SheetNames.map((n) => XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, raw: true, defval: "" }));
}

/** 엑셀 파일 → 종목 줄. 시트가 여러 개면 종목 줄이 가장 많은 시트를 고른다. */
export function importExcel(buf: ArrayBuffer, fileName: string, saved?: (sig: string) => ColumnMap | undefined): TableResult & { sheetTable: unknown[][] } {
  const sheets = readWorkbook(buf, fileName);
  let best: (TableResult & { sheetTable: unknown[][] }) | null = null;
  for (const table of sheets) {
    const result = { ...parseTable(table, saved), sheetTable: table };
    if (!best || result.rows.length > best.rows.length || (best.needsColumnPick && !result.needsColumnPick)) best = result;
  }
  return best ?? { ...parseTable([]), sheetTable: [] };
}
