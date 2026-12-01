// 규칙 문장(순수 함수): 계산된 숫자로 만든 설명 한 문장. AI가 있으면 이 문장을 쉬운 말로만 바꾼다(숫자 그대로).
import { man } from "../app/format";

export interface GoalFacts {
  phaseLabel: string;     // "퇴직 직후" / "국민연금 시작 뒤"
  netMonthly: number;
  target: number;
  targetPct: number;
  gapMonthly: number;     // +여유 / −부족
}

/** 예: "퇴직 직후 예상 세후 월 수령액은 420만 원으로 목표 500만 원의 84%예요. 월 80만 원이 부족해요." */
export function goalSentence(f: GoalFacts): string {
  const head = `${f.phaseLabel} 예상 세후 월 수령액은 ${man(f.netMonthly)}으로 목표 ${man(f.target)}의 ${Math.round(f.targetPct)}%예요.`;
  const gap = Math.abs(f.gapMonthly);
  if (gap < 10_000) return `${head} 목표와 거의 같아요.`;
  return f.gapMonthly < 0 ? `${head} 월 ${man(gap)}이 부족해요.` : `${head} 월 ${man(gap)}의 여유가 있어요.`;
}
