// 설정(톱니바퀴). S6-4에서 완성한다.
import type { ThemeMode } from "../app/themeMode";

const MODES: { id: ThemeMode; label: string }[] = [
  { id: "light", label: "밝게" },
  { id: "dark", label: "어둡게" },
  { id: "auto", label: "자동" },
];

export default function Settings({ themeMode, onThemeMode }: { themeMode: ThemeMode; onThemeMode: (m: ThemeMode) => void }) {
  return (
    <section data-screen="settings">
      <div className="card">
        <h2>화면 밝기</h2>
        <div className="seg" role="group" aria-label="화면 밝기">
          {MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={themeMode === m.id} onClick={() => onThemeMode(m.id)}>{m.label}</button>
          ))}
        </div>
      </div>
    </section>
  );
}
