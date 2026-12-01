// 규칙 문장을 AI로 쉬운 말로 바꿔 보여 주는 훅. 키가 없으면 규칙 문장 그대로(AI를 부르지 않음).
// 같은 문장은 이 탭에서 한 번만 부른다(sessionStorage 보관). AI 코드는 키가 있을 때만 불러온다(첫 화면 가볍게).
import { useEffect, useState } from "react";
import { readAiKey } from "../screens/AiKeyCard";

const CACHE = "dundeun.plain.";

export function usePlainWords(rule: string): { text: string; byAi: boolean } {
  const cached = (() => { try { return sessionStorage.getItem(CACHE + rule); } catch { return null; } })();
  const [state, setState] = useState<{ rule: string; text: string; byAi: boolean }>({ rule, text: cached ?? rule, byAi: !!cached });
  useEffect(() => {
    const key = readAiKey();
    if (!key || !rule || cached) { setState({ rule, text: cached ?? rule, byAi: !!cached }); return; }
    let alive = true;
    setState({ rule, text: rule, byAi: false });
    void import("../data/ai").then(({ explainInPlainWords, makeClient }) => explainInPlainWords(makeClient(key), rule)).then((r) => {
      if (!alive) return;
      if (r.byAi) try { sessionStorage.setItem(CACHE + rule, r.text); } catch { /* 보관 실패는 무시 */ }
      setState({ rule, ...r });
    });
    return () => { alive = false; };
  }, [rule, cached]);
  return state.rule === rule ? { text: state.text, byAi: state.byAi } : { text: cached ?? rule, byAi: !!cached };
}
