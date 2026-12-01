// 화면 밝기: 밝게 / 어둡게 / 자동(시스템 설정). 이 기기에만 저장한다.
import { useEffect, useState } from "react";

export type ThemeMode = "light" | "dark" | "auto";
const KEY = "dundeun.theme";

export function readThemeMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "auto";
  } catch {
    return "auto";
  }
}

/** 자동이면 시스템 설정을 따른다(순수 함수). */
export function resolveTheme(mode: ThemeMode, systemDark: boolean): "light" | "dark" {
  return mode === "auto" ? (systemDark ? "dark" : "light") : mode;
}

function apply(mode: ThemeMode) {
  const dark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  const theme = resolveTheme(mode, dark);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0F1513" : "#F5F6F4");
}

export function useThemeMode(): [ThemeMode, (m: ThemeMode) => void] {
  const [mode, setMode] = useState<ThemeMode>(readThemeMode);
  useEffect(() => {
    apply(mode);
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onChange = () => apply(mode);
    mq?.addEventListener("change", onChange);
    return () => mq?.removeEventListener("change", onChange);
  }, [mode]);
  const update = (m: ThemeMode) => {
    try {
      localStorage.setItem(KEY, m);
    } catch {
      /* 저장 못 해도 이번 화면에는 적용 */
    }
    setMode(m);
  };
  return [mode, update];
}
