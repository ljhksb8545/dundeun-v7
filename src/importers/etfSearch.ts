// ETF 자동완성 검색(순수 함수). 1,000개가 넘어도 한 번 만든 색인으로 바로 찾는다(목표 200ms 안).
// - 종목코드: "458730", "0008s0" → 그 종목 먼저
// - 한글 운용사명: "코덱스 미국 배당" → KODEX 미국…배당…
// - 초성: "ㅋㄷㅅ ㅁㄱ" → 코덱스 미국…
// - 띄어쓰기 무시: "미국배당다우" ↔ "미국배당 다우"
import { BRANDS, brandAlias, brandOf, replaceBrandPrefix } from "../config/brands";
import type { EtfInfo } from "../domain/etf";
import { normalizeCode } from "./normalize";

const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";

/** 한글 글자를 초성으로("코덱스" → "ㅋㄷㅅ"). 한글이 아니면 그대로(대문자). */
export function toChosung(text: string): string {
  let out = "";
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    if (c >= 0xac00 && c <= 0xd7a3) out += CHO[Math.floor((c - 0xac00) / 588)];
    else out += ch.toUpperCase();
  }
  return out;
}

const isChosungOnly = (s: string) => s.length > 0 && [...s].every((ch) => CHO.includes(ch));
/** 비교용: 공백·괄호·하이픈·점·& 제거, 대문자 */
export const squash = (s: string) => s.replace(/[\s()[\]{}\-.·_&/]+/g, "").toUpperCase();

export interface SearchIndexItem { etf: EtfInfo; key: string; cho: string; brand: string }
export type SearchIndex = SearchIndexItem[];

/** 검색 색인을 한 번 만든다. 초성은 한글 브랜드 이름으로도 만든다(KODEX → 코덱스 → ㅋㄷㅅ). */
export function buildIndex(list: EtfInfo[]): SearchIndex {
  return list.map((etf) => {
    const b = brandOf(etf.name);
    const rest = b ? etf.name.trim().slice(b.brand.length) : etf.name;
    const koreanBrand = b?.korean[0] ?? b?.brand ?? "";
    return {
      etf,
      key: squash(etf.name),
      cho: squash(toChosung(koreanBrand + rest)) + "|" + squash(toChosung(etf.name)),
      brand: b?.brand ?? "",
    };
  });
}

export interface SearchOptions { limit?: number; includeDelisted?: boolean }

/** 검색어를 단어로 나눠 모두 맞는 종목을 돌려준다. 순서: 코드 일치 → 이름이 검색어로 시작 → 짧은 이름 → 가나다. */
export function searchEtfs(index: SearchIndex, query: string, opts: SearchOptions = {}): EtfInfo[] {
  const limit = opts.limit ?? 30;
  const q = query.trim();
  if (!q) return [];
  const code = normalizeCode(q);
  const tokens = q.split(/\s+/).filter(Boolean).map((t) => {
    const brand = brandAlias(t);
    if (brand) return { kind: "brand" as const, value: squash(brand) };
    if (isChosungOnly(t)) return { kind: "cho" as const, value: t };
    return { kind: "text" as const, value: squash(replaceBrandPrefix(t)) };
  });
  const scored: { etf: EtfInfo; score: number }[] = [];
  for (const item of index) {
    if (item.etf.delisted && !opts.includeDelisted) continue;
    let score = 0;
    if (code && item.etf.code === code) score = 1000;
    else if (/^[0-9][0-9A-Z]{0,5}$/i.test(q) && item.etf.code.startsWith(q.toUpperCase())) score = 500;
    else {
      const ok = tokens.every((t) =>
        t.kind === "brand" ? item.brand && squash(item.brand) === t.value
          : t.kind === "cho" ? item.cho.includes(t.value)
            : item.key.includes(t.value) || squash(item.etf.code).includes(t.value));
      if (!ok) continue;
      const first = tokens[0];
      score = 100 + (first && first.kind !== "cho" && item.key.startsWith(first.value) ? 50 : 0);
    }
    scored.push({ etf: item.etf, score });
  }
  scored.sort((a, b) => b.score - a.score || a.etf.name.length - b.etf.name.length || a.etf.name.localeCompare(b.etf.name, "ko"));
  return scored.slice(0, limit).map((s) => s.etf);
}

/** 이름이 정확히 같은(띄어쓰기 무시) 종목 하나. 엑셀에 코드 없이 이름만 있을 때 쓴다. */
export function findByName(index: SearchIndex, name: string): EtfInfo | undefined {
  const key = squash(replaceBrandPrefix(name));
  const hits = index.filter((i) => i.key === key);
  return hits.length === 1 ? hits[0].etf : undefined;
}

export { BRANDS };
