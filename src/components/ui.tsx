// 공용 화면 조각: 카드, 큰 숫자, 진행 막대, 유형 색 막대, 배지, 대화상자, 고지 문구.
import { useEffect, type ReactNode } from "react";
import { IconClose } from "../app/icons";
import { TAX_BASE_LABEL } from "../config/taxRules";
import { ASSET_TYPE_LABEL, type AssetType } from "../domain/types";

export function Card({ title, children, className = "", testId, action }: { title?: ReactNode; children: ReactNode; className?: string; testId?: string; action?: ReactNode }) {
  return (
    <section className={`card ${className}`} data-testid={testId}>
      {(title || action) && (
        <div className="row" style={{ marginBottom: 8 }}>
          {title ? <h2 style={{ margin: 0 }}>{title}</h2> : <span />}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Progress({ ratio, label }: { ratio: number; label: string }) {
  const w = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(w)}>
      <span style={{ width: `${w}%` }} />
    </div>
  );
}

export const TYPE_COLOR: Record<AssetType, string> = {
  bond: "var(--t-bond)", divgrowth: "var(--t-divgrowth)", growth: "var(--t-growth)", reit: "var(--t-reit)", cc: "var(--t-cc)", cash: "var(--t-cash)",
};

/** 유형별 색 막대 + 범례(0%는 숨김) */
export function MixBar({ parts, legend = true }: { parts: Partial<Record<AssetType, number>>; legend?: boolean }) {
  const total = Object.values(parts).reduce((s, v) => s + (v ?? 0), 0) || 1;
  const items = (Object.keys(ASSET_TYPE_LABEL) as AssetType[]).map((t) => ({ t, v: (parts[t] ?? 0) / total })).filter((x) => x.v > 0.0005);
  return (
    <div>
      <div className="mixbar" role="img" aria-label={items.map((x) => `${ASSET_TYPE_LABEL[x.t]} ${Math.round(x.v * 100)}%`).join(", ")}>
        {items.map((x) => <span key={x.t} style={{ width: `${x.v * 100}%`, background: TYPE_COLOR[x.t] }} />)}
      </div>
      {legend && (
        <div className="legend small muted" style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", marginTop: 6 }}>
          {items.map((x) => (
            <span key={x.t} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <i style={{ width: 10, height: 10, borderRadius: 3, background: TYPE_COLOR[x.t], display: "inline-block" }} />
              {ASSET_TYPE_LABEL[x.t]} {Math.round(x.v * 100)}%
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function Badge({ children, tone }: { children: ReactNode; tone?: "warn" | "good" }) {
  return <span className={`badge ${tone ?? ""}`}>{children}</span>;
}

/** 아래에서 올라오는 대화상자(PC는 가운데). Esc·바깥 누르기로 닫힘. */
export function Sheet({ title, onClose, children, testId }: { title: string; onClose: () => void; children: ReactNode; testId?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} data-testid={testId} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontSize: 19 }}>{title}</h2>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}><IconClose /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** 투자자문으로 보이지 않게 늘 붙이는 말 */
export function Disclaimer({ tax = false }: { tax?: boolean }) {
  return (
    <p className="disclaimer">
      과거 자료 기준 참고 정보이며 수익을 보장하지 않아요. 사고팔기는 스스로 판단해 주세요.
      {tax && ` ${TAX_BASE_LABEL} 기준 세법이에요. 실제 신청 전 증권사·세무사에게 확인하세요.`}
    </p>
  );
}

/** 숫자 입력(쉼표 허용, 원 단위) */
export function MoneyInput({ id, label, value, onChange, placeholder, hint }: { id: string; label: string; value: number | null; onChange: (v: number | null) => void; placeholder?: string; hint?: string }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} inputMode="numeric" placeholder={placeholder} value={value === null ? "" : value.toLocaleString("ko-KR")}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d]/g, "");
          onChange(raw ? Number(raw) : null);
        }} />
      {hint && <span className="small muted">{hint}</span>}
    </div>
  );
}
