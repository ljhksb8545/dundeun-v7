// ETF 브랜드(상품명 맨 앞 영문) ↔ 한글로 부르는 이름·옛 이름. 자동완성에서 "코덱스 미국" → "KODEX 미국"으로 읽는다.
// 확인(2026-12-01 웹 검색):
//  - 키움투자자산운용: 2025-01 'KOSEF'·'히어로즈'를 'KIWOOM'으로 통합 — https://www.etoday.co.kr/news/view/2437335
//    (명세의 "히어로즈=HANARO"는 틀려서 KIWOOM으로 고침. HANARO는 NH-Amundi의 '하나로')
//  - 타임폴리오자산운용: 2026-01-22부터 'TIMEFOLIO' → 'TIME' — https://www.heraldk.com/article/2026012018223908855
//  - 마이다스에셋운용: 2026-04 '마이다스' → 'MIDAS' — https://core.asiae.co.kr/article/2026042811250554272
//  - KB자산운용 KBSTAR→RISE, 한화자산운용 ARIRANG→PLUS(2024-07 무렵) — https://ceoscoredaily.com/page/view/2024072513482371704
//  - 한국투자신탁운용 KINDEX→ACE(2022)
// 브랜드가 새로 바뀌면 이 표만 고친다(상품명은 매일 받는 ETF 목록이 기준).

export interface Brand {
  brand: string;          // 상품명 맨 앞 표기
  manager: string;        // 운용사(한글)
  korean: string[];       // 한글로 부르는 이름(검색어)
  old: string[];          // 옛 브랜드(영문·한글)
}

export const BRANDS: Brand[] = [
  { brand: "KODEX", manager: "삼성자산운용", korean: ["코덱스"], old: [] },
  { brand: "TIGER", manager: "미래에셋자산운용", korean: ["타이거"], old: [] },
  { brand: "ACE", manager: "한국투자신탁운용", korean: ["에이스"], old: ["KINDEX", "킨덱스"] },
  { brand: "SOL", manager: "신한자산운용", korean: ["솔", "쏠"], old: [] },
  { brand: "RISE", manager: "KB자산운용", korean: ["라이즈"], old: ["KBSTAR", "케이비스타", "KB스타"] },
  { brand: "PLUS", manager: "한화자산운용", korean: ["플러스"], old: ["ARIRANG", "아리랑"] },
  { brand: "KIWOOM", manager: "키움투자자산운용", korean: ["키움"], old: ["KOSEF", "코세프", "HEROES", "히어로즈"] },
  { brand: "HANARO", manager: "NH-Amundi자산운용", korean: ["하나로"], old: [] },
  { brand: "1Q", manager: "하나자산운용", korean: ["원큐"], old: [] },
  { brand: "TIME", manager: "타임폴리오자산운용", korean: ["타임"], old: ["TIMEFOLIO", "타임폴리오"] },
  { brand: "MIDAS", manager: "마이다스에셋자산운용", korean: [], old: ["마이다스"] },
  { brand: "BNK", manager: "BNK자산운용", korean: ["비엔케이"], old: [] },
  { brand: "WON", manager: "우리자산운용", korean: ["우리"], old: [] },
  { brand: "TREX", manager: "유리자산운용", korean: ["트렉스"], old: [] },
  { brand: "FOCUS", manager: "브이아이자산운용", korean: ["포커스"], old: [] },
  { brand: "UNICORN", manager: "현대자산운용", korean: ["유니콘"], old: [] },
  { brand: "VITA", manager: "한국투자밸류자산운용", korean: ["비타"], old: [] },
  { brand: "에셋플러스", manager: "에셋플러스자산운용", korean: [], old: [] },
];

/** 상품명 맨 앞 브랜드(옛 브랜드 포함 인식). 없으면 "" */
export function brandOf(name: string): Brand | undefined {
  const upper = name.trim().toUpperCase();
  return BRANDS.find((b) => upper.startsWith(b.brand.toUpperCase()))
    ?? BRANDS.find((b) => b.old.some((o) => upper.startsWith(o.toUpperCase())));
}

/** 검색어 한 단어가 브랜드를 가리키면 그 브랜드 표기(KODEX 등). 단어 전체가 같을 때만(예: "솔" → SOL, "솔라"는 아님). */
export function brandAlias(token: string): string | undefined {
  const t = token.trim().toUpperCase();
  for (const b of BRANDS) {
    if (b.brand.toUpperCase() === t) return b.brand;
    if (b.korean.some((k) => k.toUpperCase() === t) || b.old.some((o) => o.toUpperCase() === t)) return b.brand;
  }
  return undefined;
}

/** 붙여 쓴 한글 브랜드 앞부분을 바꾼다: "코덱스미국" → "KODEX미국"(두 글자 이상 이름만) */
export function replaceBrandPrefix(token: string): string {
  const t = token.trim();
  for (const b of BRANDS) {
    for (const alias of [...b.korean, ...b.old]) {
      if (alias.length >= 2 && t.toUpperCase().startsWith(alias.toUpperCase()) && t.length > alias.length) {
        return b.brand + t.slice(alias.length);
      }
    }
  }
  return t;
}
