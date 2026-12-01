// Anthropic 키(선택, 이 기기에만 저장). 키가 있으면 사진 인식·쉬운 말 설명을 켠다(S7).
import { useState } from "react";
import { Card } from "../components/ui";

export const AI_KEY = "dundeun.anthropicKey";
export function readAiKey(): string {
  try { return localStorage.getItem(AI_KEY) ?? ""; } catch { return ""; }
}

export default function AiKeyCard() {
  const [has, setHas] = useState(!!readAiKey());
  const [value, setValue] = useState("");
  return (
    <Card title="AI 설명·사진 인식(선택)" testId="ai-card">
      <p className="lead">{has ? "키가 이 기기에 있어요." : "Anthropic 키를 넣으면 잔고 사진 읽기와 쉬운 말 설명을 쓸 수 있어요. 키는 이 기기에만 저장돼요."}</p>
      {!has ? (
        <div className="field">
          <label htmlFor="ai-key">Anthropic 키</label>
          <input id="ai-key" type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} placeholder="sk-ant-..." />
          <button type="button" className="btn primary" disabled={!value.trim()} onClick={() => { localStorage.setItem(AI_KEY, value.trim()); setValue(""); setHas(true); }}>이 기기에 저장</button>
        </div>
      ) : <button type="button" className="btn" onClick={() => { localStorage.removeItem(AI_KEY); setHas(false); }}>키 지우기</button>}
    </Card>
  );
}
