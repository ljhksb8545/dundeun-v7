// 자동완성 속도: 실제 수집 목록(약 1,200개)이 있으면 그것으로, 없으면 1,200개 가짜 목록으로 200ms 안인지 본다.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EtfInfo } from "../../src/domain/etf";
import { buildIndex, searchEtfs } from "../../src/importers/etfSearch";
import { REAL as ETFS } from "./fixtures/etfs";

function list(): EtfInfo[] {
  const real = "public/data/etf_list.json";
  if (existsSync(real)) {
    const j = JSON.parse(readFileSync(real, "utf8"));
    return (Array.isArray(j) ? j : j.etfs ?? j.items) as EtfInfo[];
  }
  return Array.from({ length: 1200 }, (_, i) => ({ ...ETFS[i % ETFS.length], code: String(100000 + i), name: `${ETFS[i % ETFS.length].name} ${i}` }));
}

describe("자동완성 속도", () => {
  it("입력 한 번 검색이 200ms 안(최악 기준)", () => {
    const etfs = list();
    expect(etfs.length).toBeGreaterThan(500);
    const index = buildIndex(etfs);
    let worst = 0;
    for (const q of ["타", "타이거 미국", "ㅋㄷㅅ", "458730", "커버드콜", "미국배당다우존스", "kodex 200"]) {
      const t0 = performance.now();
      searchEtfs(index, q, { limit: 20 });
      worst = Math.max(worst, performance.now() - t0);
    }
    console.log(`자동완성(${etfs.length}개) 가장 느린 입력: ${worst.toFixed(1)}ms`);
    expect(worst).toBeLessThan(200);
  });
});
