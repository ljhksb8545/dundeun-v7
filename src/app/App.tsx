// 앱 틀: 휴대폰은 아래 탭 3개, PC(폭 900px 이상)는 왼쪽 세로 메뉴. 설정은 오른쪽 위 톱니바퀴 하나.
import { lazy, Suspense, useEffect } from "react";
import { IconExplore, IconGear, IconGoal, IconHoldings, LogoMark } from "./icons";
import { go, TABS, useRoute, type TabId } from "./router";
import { useThemeMode } from "./themeMode";
import { useApp } from "./store";
import Goal from "../screens/Goal";

// 첫 화면(내 목표)만 바로 싣고, 나머지는 눌렀을 때 불러온다(첫 화면 2초 안 목표).
const Holdings = lazy(() => import("../screens/Holdings"));
const Explore = lazy(() => import("../screens/Explore"));
const Settings = lazy(() => import("../screens/Settings"));

const TAB_ICON: Record<TabId, (p: { size?: number }) => React.ReactElement> = {
  goal: IconGoal,
  holdings: IconHoldings,
  explore: IconExplore,
};

function TabButtons() {
  const route = useRoute();
  return (
    <>
      {TABS.map((t) => {
        const Icon = TAB_ICON[t.id];
        return (
          <button key={t.id} type="button" className="tab" data-tab={t.id}
            aria-current={route.tab === t.id ? "page" : undefined} onClick={() => go(t.id)}>
            <Icon size={24} />
            <span>{t.label}</span>
          </button>
        );
      })}
    </>
  );
}

export default function App() {
  const route = useRoute();
  const [themeMode, setThemeMode] = useThemeMode();
  const sample = useApp((s) => s.sample);
  const exitSample = useApp((s) => s.exitSample);
  const refreshMarket = useApp((s) => s.refreshMarket);
  // 시작할 때 시장 자료(바뀐 것만) 받기
  useEffect(() => { void refreshMarket(); }, [refreshMarket]);
  // 동기화: 구글 클라이언트 ID가 있을 때만 코드가 일을 한다(연결돼 있으면 열 때 확인 + 저장 때 올리기)
  useEffect(() => { let stop = () => {}; void import("../sync/engine").then((m) => { stop = m.startSync(); }); return () => stop(); }, []);
  const title = route.tab === "settings" ? "설정" : TABS.find((t) => t.id === route.tab)?.label ?? "든든연금";

  return (
    <div className="shell">
      <nav className="sidenav" aria-label="주 메뉴">
        <div className="brand-mark"><LogoMark size={30} /> 든든연금</div>
        <TabButtons />
      </nav>
      <div className="content">
        <header className="topbar">
          <div className="brand-mark"><LogoMark size={26} /></div>
          <h1>{title}</h1>
          <button type="button" className="icon-btn" aria-label="설정" data-testid="open-settings"
            onClick={() => go("settings")}>
            <IconGear />
          </button>
        </header>
        <main className="main" id="main">
          {sample && (
            <div className="banner sample row" role="status" data-testid="sample-banner">
              <span>샘플 · 저장되지 않아요</span>
              <button type="button" className="btn" style={{ minHeight: 40 }} onClick={() => void exitSample()}>샘플 끝내기</button>
            </div>
          )}
          <Suspense fallback={<p className="muted">불러오는 중이에요…</p>}>
            {route.tab === "goal" && <Goal />}
            {route.tab === "holdings" && <Holdings parts={route.parts} />}
            {route.tab === "explore" && <Explore parts={route.parts} />}
            {route.tab === "settings" && <Settings themeMode={themeMode} onThemeMode={setThemeMode} parts={route.parts} />}
          </Suspense>
        </main>
      </div>
      <nav className="tabbar" aria-label="아래 메뉴">
        <TabButtons />
      </nav>
    </div>
  );
}
