// 종목 자동완성 입력칸: 코드 6자리·이름 일부·한글 운용사명·초성으로 찾고 ↑↓ + Enter 또는 눌러서 고른다.
import { useId, useMemo, useState } from "react";
import { useApp } from "../app/store";
import { ETF_CATEGORY_LABEL, type EtfInfo } from "../domain/etf";
import { searchEtfs } from "../importers/etfSearch";
import { won } from "../app/format";

export default function EtfPicker({ onPick, label = "종목 찾기", placeholder = "종목명이나 코드 (예: 코덱스 미국 배당, 458730, ㅋㄷㅅ)", autoFocus = false }: {
  onPick: (etf: EtfInfo) => void; label?: string; placeholder?: string; autoFocus?: boolean;
}) {
  const index = useApp((s) => s.index);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const results = useMemo(() => searchEtfs(index, q, { limit: 20 }), [index, q]);
  const pick = (e: EtfInfo) => { onPick(e); setQ(""); setActive(0); };
  return (
    <div className="field" style={{ position: "relative" }}>
      <label htmlFor={`${listId}-input`}>{label}</label>
      <input id={`${listId}-input`} role="combobox" aria-expanded={results.length > 0} aria-controls={listId} autoComplete="off"
        autoFocus={autoFocus} value={q} placeholder={placeholder}
        aria-activedescendant={results[active] ? `${listId}-${results[active].code}` : undefined}
        onChange={(e) => { setQ(e.target.value); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === "Enter" && results[active]) { e.preventDefault(); pick(results[active]); }
        }} />
      {q && index.length === 0 && <span className="small muted">종목 목록을 아직 받지 못했어요. 인터넷 연결을 확인해 주세요.</span>}
      {q && index.length > 0 && results.length === 0 && <span className="small muted">맞는 종목이 없어요. 띄어쓰기를 바꾸거나 종목코드로 찾아보세요.</span>}
      {results.length > 0 && (
        <ul id={listId} role="listbox" className="list card" style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 30, maxHeight: "50vh", overflow: "auto", padding: "4px 12px", marginTop: 4 }}>
          {results.map((e, i) => (
            <li key={e.code} id={`${listId}-${e.code}`} role="option" aria-selected={i === active} style={{ padding: 0 }}>
              <button type="button" className="item" style={{ padding: "8px 0", background: i === active ? "var(--brand-soft)" : undefined }}
                onMouseEnter={() => setActive(i)} onClick={() => pick(e)}>
                <strong>{e.name}</strong>
                <span className="small muted" style={{ display: "block" }}>
                  {e.code} · {ETF_CATEGORY_LABEL[e.category]}{e.monthly ? " · 월배당" : ""} · {won(e.price)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
