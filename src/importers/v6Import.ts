// 이전 파이썬판(v6) 데이터 파일(pension_data.json) → v7 데이터. 순수 함수.
// v6 형식: accounts[{id,name,type,cash,holdings:[{kind:"ETF",code,name,qty,avg_price,cur_price,...} | {kind:"예금",principal,value,rate,maturity_date,...}]}], profile{...}
import type { Account, AccountType, AppData, Cash, Holding, OtherAsset, OtherKind } from "../domain/types";
import { ACCOUNT_TYPES, DEFAULT_PROFILE, emptyData } from "../domain/types";
import { mergeSameCode, normalizeCode } from "./normalize";

export interface V6Result { data: AppData; notes: string[] }

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[,\s원주]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

/** v6 상품 종류 → v7 기타 상품 종류(RP는 예금으로, 기타는 펀드로 본다) */
function otherKind(kind: string): OtherKind {
  if (kind === "이율보증형" || kind === "펀드" || kind === "채권") return kind;
  if (kind === "기타") return "펀드";
  return "예금"; // 예금·RP
}

export function convertV6(raw: Record<string, unknown>, now = new Date()): V6Result {
  const notes: string[] = [];
  const data = emptyData();
  const stamp = now.toISOString();
  const accounts = Array.isArray(raw.accounts) ? (raw.accounts as Record<string, unknown>[]) : [];
  accounts.forEach((a, index) => {
    const id = String(a.id || `v6acc${index + 1}`);
    const type = (ACCOUNT_TYPES as readonly string[]).includes(String(a.type)) ? (a.type as AccountType) : "일반";
    if (type !== a.type) notes.push(`'${a.name}' 계좌 유형(${String(a.type)})을 '일반'으로 바꿨어요.`);
    const account: Account = { id, name: String(a.name || `${type} 계좌`), type, order: index, createdAt: stamp };
    data.accounts.push(account);
    const cash: Cash = { accountId: id, amount: num(a.cash), updatedAt: stamp };
    if (cash.amount > 0) data.cash.push(cash);
    const etfs: Holding[] = [];
    for (const h of Array.isArray(a.holdings) ? (a.holdings as Record<string, unknown>[]) : []) {
      const kind = String(h.kind || "ETF");
      if (kind === "ETF") {
        const code = normalizeCode(h.code);
        const name = String(h.name || code || "이름 없음");
        if (!code) notes.push(`'${name}'은(는) 종목코드가 없어 이름만 가져왔어요. 내 종목에서 코드를 넣어 주세요.`);
        etfs.push({
          id: `${id}:${code || `name:${name}`}`, accountId: id, code, name, qty: num(h.qty), avgPrice: num(h.avg_price),
          curPrice: num(h.cur_price) || undefined, priceAsOf: typeof h.price_as_of === "string" ? h.price_as_of : undefined,
          updatedAt: stamp,
        });
      } else {
        const other: OtherAsset = {
          id: `${id}:o:${String(h.id || data.otherAssets.length + 1)}`, accountId: id, name: String(h.name || kind),
          kind: otherKind(kind), amount: num(h.value) || num(h.principal),
          rate: h.rate === null || h.rate === undefined || h.rate === "" ? null : num(h.rate),
          maturity: typeof h.maturity_date === "string" ? h.maturity_date : null, updatedAt: stamp,
        };
        if (kind === "RP" || kind === "기타") notes.push(`'${other.name}'(${kind})은(는) '${other.kind}'(으)로 가져왔어요.`);
        data.otherAssets.push(other);
      }
    }
    const merged = mergeSameCode(etfs);
    if (merged.length < etfs.length) notes.push(`'${account.name}'의 같은 종목 ${etfs.length - merged.length}줄을 하나로 합쳤어요.`);
    data.holdings.push(...merged);
  });
  const p = (raw.profile ?? {}) as Record<string, unknown>;
  const birth = typeof p.birth === "string" ? Number(p.birth.slice(0, 4)) : null;
  data.profile = {
    ...DEFAULT_PROFILE,
    birthYear: birth && birth > 1900 ? birth : null,
    nationalPensionMonthly: num(p.national_pension_monthly),
    monthlyContribution: num(p.monthly_contribution),
  };
  // 목표 월액은 v7 목표(500만 원)를 쓴다. v6 값이 있으면 알려만 준다.
  if (num(p.target_monthly) && num(p.target_monthly) !== DEFAULT_PROFILE.targetMonthly) {
    notes.push(`v6 목표 월 생활비(${Math.round(num(p.target_monthly) / 10000)}만 원) 대신 v7 목표 500만 원으로 시작해요. 설정에서 바꿀 수 있어요.`);
  }
  // DC 계좌 퇴직금 원금(이연퇴직소득)이 v6에 있으면 가져온다.
  const dcPrincipal = accounts.filter((a) => a.type === "DC")
    .reduce((s, a) => s + num((a.sources as Record<string, unknown> | undefined)?.retire_principal), 0);
  if (dcPrincipal > 0) data.profile.dcRetirePrincipal = dcPrincipal;
  return { data, notes };
}
