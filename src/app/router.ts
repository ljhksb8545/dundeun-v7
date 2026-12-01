// 아주 작은 화면 이동: 주소의 # 뒤를 읽는다(GitHub Pages·앱 안에서 모두 새로고침해도 같은 화면).
// 예) #/goal, #/holdings, #/explore, #/explore/etf/458730, #/explore/plan, #/settings
import { useEffect, useState } from "react";

export type TabId = "goal" | "holdings" | "explore";
export const TABS: { id: TabId; label: string }[] = [
  { id: "goal", label: "내 목표" },
  { id: "holdings", label: "내 종목" },
  { id: "explore", label: "찾아보기" },
];

export type Route = { tab: TabId | "settings"; parts: string[] };

/** "#/explore/etf/458730" → { tab: "explore", parts: ["etf", "458730"] } (순수 함수) */
export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  const head = parts[0];
  if (head === "settings") return { tab: "settings", parts: parts.slice(1) };
  if (head === "holdings" || head === "explore" || head === "goal") return { tab: head, parts: parts.slice(1) };
  return { tab: "goal", parts: [] };
}

export function go(path: string): void {
  window.location.hash = path.startsWith("#") ? path : `#/${path.replace(/^\//, "")}`;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}
