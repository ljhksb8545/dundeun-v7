// S7 AI 시험: 진짜 키·네트워크 없이 가짜 클라이언트로만 시험한다.
import { describe, expect, it, vi } from "vitest";
import { explainInPlainWords, friendlyError, keepsNumbers, numbersIn, photoRowsToImport, readHoldingsFromImage, type AiClient } from "../../src/data/ai";
import { goalSentence } from "../../src/domain/explain";

const FAKE_KEY = "sk-ant-test-0000";

function fakeClient(reply: Record<string, unknown> | Error): { client: AiClient; calls: unknown[] } {
  const calls: unknown[] = [];
  const parse = vi.fn(async (params: unknown) => {
    calls.push(params);
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return { client: { beta: { messages: { parse } } } as unknown as AiClient, calls };
}

describe("사진 → 종목 표", () => {
  const raw = {
    rows: [
      { name: "TIGER 미국배당다우존스", code: "A458730", qty: "1,000주", avgPrice: "13,000원", curPrice: "", value: "" },
      { name: "KODEX 200", code: "", qty: "10", avgPrice: "", curPrice: "35,000", value: "350,000" },
      { name: "합계", code: "", qty: "", avgPrice: "", curPrice: "", value: "1,000,000" },
    ],
    note: "",
  };
  it("숫자·코드를 정리하고 수량 없는 줄은 뺀다", () => {
    expect(photoRowsToImport(raw)).toEqual([
      { code: "458730", name: "TIGER 미국배당다우존스", qty: 1000, avgPrice: 13000, curPrice: null, value: null },
      { code: "", name: "KODEX 200", qty: 10, avgPrice: 0, curPrice: 35000, value: 350000 },
    ]);
  });
  it("모델·대체 모델·이미지 블록을 보내고 결과를 행으로 돌려준다", async () => {
    const { client, calls } = fakeClient({ stop_reason: "end_turn", parsed_output: raw, content: [] });
    const out = await readHoldingsFromImage(client, "AAAA", "image/png");
    expect(out.rows).toHaveLength(2);
    const p = calls[0] as Record<string, any>;
    expect(p.model).toBe("claude-opus-5-5");
    expect(p.fallbacks).toBe("default");
    expect(p.betas).toContain("server-side-fallback-2026-07-01");
    expect(p.messages[0].content[0]).toEqual({ type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } });
    expect(p.output_config.format).toBeTruthy();
  });
  it("거절·인증 오류는 쉬운 문구로, 키 값은 오류에 없다", async () => {
    await expect(readHoldingsFromImage(fakeClient({ stop_reason: "refusal", parsed_output: null, content: [] }).client, "A", "image/png")).rejects.toThrow("읽을 수 없었어요");
    const err = Object.assign(new Error(`401 invalid x-api-key ${FAKE_KEY}`), { status: 401 });
    const p = readHoldingsFromImage(fakeClient(err).client, "A", "image/png");
    await expect(p).rejects.toThrow("키가 맞지 않아요");
    await p.catch((e: Error) => expect(e.message).not.toContain(FAKE_KEY));
    expect(friendlyError({ status: 429 })).toContain("요청이 많아요");
  });
});

describe("쉬운 말 설명(숫자는 바꾸지 않음)", () => {
  const rule = goalSentence({ phaseLabel: "퇴직 직후", netMonthly: 4_200_000, target: 5_000_000, targetPct: 84, gapMonthly: -800_000 });
  it("규칙 문장", () => {
    expect(rule).toBe("퇴직 직후 예상 세후 월 수령액은 420만 원으로 목표 500만 원의 84%예요. 월 80만 원이 부족해요.");
    expect(goalSentence({ phaseLabel: "국민연금 시작 뒤", netMonthly: 5_600_000, target: 5_000_000, targetPct: 112, gapMonthly: 600_000 })).toContain("60만 원의 여유");
  });
  it("숫자 비교", () => {
    expect(numbersIn("4,200만 원·84% 1.5배")).toEqual(["4200", "84", "1.5"]);
    expect(keepsNumbers(rule, "퇴직하면 한 달에 420만 원쯤 받아요. 목표보다 80만 원 모자라요.")).toBe(true);
    expect(keepsNumbers(rule, "한 달에 430만 원을 받아요.")).toBe(false);
  });
  it("키가 없으면 AI를 부르지 않고 규칙 문장", async () => {
    expect(await explainInPlainWords(null, rule)).toEqual({ text: rule, byAi: false });
  });
  it("AI 문장이 숫자를 지키면 쓴다", async () => {
    const text = "퇴직하면 한 달에 420만 원쯤 받아서 목표 500만 원의 84%예요. 80만 원이 모자라요.";
    const { client, calls } = fakeClient({ stop_reason: "end_turn", content: [{ type: "text", text }] });
    expect(await explainInPlainWords(client, rule)).toEqual({ text, byAi: true });
    expect((calls[0] as Record<string, unknown>).fallbacks).toBe("default");
  });
  it("숫자를 바꾸거나·권유하거나·거절·오류면 규칙 문장으로 돌아간다", async () => {
    for (const reply of [
      { stop_reason: "end_turn", content: [{ type: "text", text: "한 달에 450만 원을 받아요." }] },
      { stop_reason: "end_turn", content: [{ type: "text", text: "420만 원이에요. 지금 사세요." }] },
      { stop_reason: "refusal", content: [] },
      new Error("network"),
    ]) expect(await explainInPlainWords(fakeClient(reply).client, rule)).toEqual({ text: rule, byAi: false });
  });
});
