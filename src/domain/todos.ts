// 이번 달 할 일(최대 3줄, 규칙으로 만든다). 순수 함수.
import { RETIRE_RISK_LIMIT } from "../config/taxRules";
import { riskRatio, wonLabel, type Position } from "./holdingsView";
import { RETIRE_TYPES, type AppData, type Withdrawal } from "./types";

export interface Todo { id: string; level: "warn" | "info"; text: string; link?: string }

/** 다음 인출 날짜(오늘 포함 이후) */
export function nextWithdrawalDate(w: Withdrawal, today: Date): Date {
  const y = today.getFullYear();
  const t0 = new Date(y, today.getMonth(), today.getDate());
  if (w.repeat === "monthly") {
    let d = new Date(y, today.getMonth(), w.day);
    if (d < t0) d = new Date(y, today.getMonth() + 1, w.day);
    return d;
  }
  let d = new Date(Math.max(y, w.startYear ?? y), w.month - 1, w.day);
  if (d < t0) d = new Date(d.getFullYear() + 1, w.month - 1, w.day);
  return d;
}

export function buildTodos(data: AppData, pos: Position[], today: Date, lastUpdated: Date | null): Todo[] {
  const todos: Todo[] = [];
  // 1) 정기 인출 2주 전 알림 + 현금 준비 확인
  for (const w of data.withdrawals) {
    const when = nextWithdrawalDate(w, today);
    const days = Math.round((when.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000);
    if (days <= 14) {
      const account = data.accounts.find((a) => a.id === w.accountId);
      const cash = data.cash.find((c) => c.accountId === w.accountId)?.amount ?? 0;
      const ready = cash >= w.amount;
      todos.push({
        id: `wd:${w.id}`, level: ready ? "info" : "warn",
        text: `${when.getMonth() + 1}월 ${when.getDate()}일 ${account?.name ?? "계좌"} ${wonLabel(w.amount)} 인출 예정, 현금 ${wonLabel(cash)} 준비됨${ready ? "" : " — 부족해요"}`,
        link: "holdings",
      });
    }
  }
  // 2) DC·IRP 위험자산 70% 한도
  for (const a of data.accounts.filter((x) => RETIRE_TYPES.includes(x.type))) {
    const r = riskRatio(a, pos);
    if (r > RETIRE_RISK_LIMIT) todos.push({ id: `risk:${a.id}`, level: "warn", text: `${a.name} 위험자산 ${Math.round(r * 100)}% — ${Math.round(RETIRE_RISK_LIMIT * 100)}% 한도 초과`, link: "holdings" });
  }
  // 3) 원금 감소 종목
  const eroding = pos.filter((p) => p.eroding).length;
  if (eroding) todos.push({ id: "erode", level: "warn", text: `원금 감소 종목 ${eroding}개 확인`, link: "explore/replace" });
  // 4) 잔고 갱신
  if (lastUpdated) {
    const days = Math.floor((today.getTime() - lastUpdated.getTime()) / 86400000);
    if (days >= 30) todos.push({ id: "stale", level: "info", text: `잔고 갱신한 지 ${days}일 지났어요 — 엑셀 올리기로 맞춰 주세요`, link: "holdings/import" });
  }
  // 5) 상장폐지 종목
  const delisted = pos.filter((p) => p.delisted).length;
  if (delisted) todos.push({ id: "delisted", level: "warn", text: `상장폐지 종목 ${delisted}개 — 상환금이 들어왔는지 확인`, link: "holdings" });
  // 경고 먼저, 최대 3줄
  return todos.sort((a, b) => (a.level === b.level ? 0 : a.level === "warn" ? -1 : 1)).slice(0, 3);
}
