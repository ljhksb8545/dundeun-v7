// 샘플 데이터(저장하지 않음, 화면에 "샘플" 띠). 실제 ETF 코드로 만들고, 시장 자료가 있으면 그 가격을 쓴다.
import type { EtfInfo } from "../domain/etf";
import { DEFAULT_PROFILE, type AppData, type Holding } from "../domain/types";

const NOW = () => new Date().toISOString();

export function makeSampleData(etfs: EtfInfo[] = []): AppData {
  const price = (code: string, fallback: number) => etfs.find((e) => e.code === code)?.price || fallback;
  const name = (code: string, fallback: string) => etfs.find((e) => e.code === code)?.name || fallback;
  const h = (accountId: string, code: string, fallbackName: string, qty: number, avgRatio: number, fallbackPrice: number): Holding => {
    const cur = price(code, fallbackPrice);
    return { id: `${accountId}:${code}`, accountId, code, name: name(code, fallbackName), qty, avgPrice: Math.round(cur * avgRatio), curPrice: cur, updatedAt: NOW() };
  };
  const now = NOW();
  const accounts = [
    { id: "s-dc", name: "미래에셋 DC", type: "DC" as const, order: 0, createdAt: now },
    { id: "s-irp", name: "삼성 IRP", type: "IRP" as const, order: 1, createdAt: now },
    { id: "s-ps", name: "한투 연금저축", type: "연금저축" as const, order: 2, createdAt: now },
    { id: "s-isa", name: "키움 ISA", type: "ISA" as const, order: 3, createdAt: now },
    { id: "s-gen", name: "키움 일반", type: "일반" as const, order: 4, createdAt: now },
  ];
  const holdings = [
    h("s-dc", "458730", "TIGER 미국배당다우존스", 4000, 0.92, 15000),
    h("s-dc", "0008S0", "TIGER 미국배당다우존스타겟데일리커버드콜", 4577, 0.95, 9600),
    h("s-dc", "214980", "KODEX 단기채권PLUS", 600, 0.98, 110000),
    h("s-irp", "475080", "KODEX 테슬라커버드콜채권혼합액티브", 3000, 1.05, 7800),
    h("s-irp", "360750", "TIGER 미국S&P500", 1500, 0.8, 25000),
    h("s-ps", "489250", "KODEX 미국배당다우존스", 3000, 0.9, 12000),
    h("s-ps", "133690", "TIGER 미국나스닥100", 200, 0.7, 160000),
    h("s-isa", "161510", "PLUS 고배당주", 1500, 0.85, 20000),
    h("s-gen", "329200", "TIGER 리츠부동산인프라", 3000, 1.1, 4500),
  ];
  const otherAssets = [
    { id: "s-irp:o:1", accountId: "s-irp", name: "○○저축은행 정기예금 1년", kind: "예금" as const, amount: 20_000_000, rate: 3.4, maturity: "2027-03-02", updatedAt: now },
    { id: "s-dc:o:1", accountId: "s-dc", name: "□□생명 이율보증형 3년", kind: "이율보증형" as const, amount: 30_000_000, rate: 3.8, maturity: "2028-03-04", updatedAt: now },
  ];
  const cash = accounts.map((a, i) => ({ accountId: a.id, amount: [3_000_000, 6_000_000, 500_000, 1_000_000, 2_000_000][i], updatedAt: now }));
  // 최근 7개월 기록(원금 지킴이 그래프용)
  const total = (id: string) => holdings.filter((x) => x.accountId === id).reduce((s, x) => s + x.qty * (x.curPrice ?? 0), 0)
    + otherAssets.filter((o) => o.accountId === id).reduce((s, o) => s + o.amount, 0) + (cash.find((c) => c.accountId === id)?.amount ?? 0);
  const today = new Date();
  const snapshots = accounts.flatMap((a) => Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth() - (6 - i), 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const wobble = [0.96, 0.98, 0.97, 1.0, 0.99, 1.01, 1][i];
    return { id: `${a.id}:${month}`, accountId: a.id, month, value: Math.round(total(a.id) * wobble), inflow: i === 3 && a.id === "s-ps" ? 3_000_000 : 0, recordedAt: now };
  }));
  return {
    accounts, holdings, otherAssets, cash, snapshots, importProfiles: [],
    withdrawals: [{ id: "s-w1", accountId: "s-irp", repeat: "yearly", month: 1, day: 5, amount: 5_000_000, startYear: 2031, note: "IRP 생활비" }],
    profile: { ...DEFAULT_PROFILE, birthYear: 1968, nationalPensionMonthly: 1_500_000, monthlyContribution: 1_000_000, lossTolerance: 80_000_000, dcRetirePrincipal: 150_000_000 },
  };
}
