// AI(선택 기능): 사용자가 설정에 넣은 자기 Anthropic 키로 브라우저에서 바로 부른다.
// ① 잔고 화면 사진 → 종목 표(JSON)  ② 계산된 문장을 쉬운 말로 다시 쓰기(숫자는 절대 바꾸지 않음).
// 키가 없거나 실패하면 언제나 규칙 문장·다른 입력 방법으로 돌아간다(기능이 깨지지 않음).
// 모델: claude-opus-5-5 (claude-api 스킬 모델표, 2026-12-01 확인). 거절 시 서버 쪽 대체 모델 사용(fallbacks: "default").
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import { normalizeCode, parseNumber } from "../importers/normalize";
import type { ImportRow } from "../importers/table";

export const AI_MODEL = "claude-opus-5-5";
const BETAS = ["server-side-fallback-2026-07-01"];

/** 시험에서 바꿔 끼울 수 있게 필요한 부분만 */
export interface AiClient {
  beta: { messages: { parse: Anthropic["beta"]["messages"]["parse"] } };
}

export function makeClient(apiKey: string): AiClient {
  // 사용자가 자기 키를 자기 기기에서만 쓰는 구조라 브라우저 직접 호출을 허용한다.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
}

// ── ① 사진 → 종목 표 ──────────────────────────────────────────

const RowSchema = z.object({
  name: z.string().describe("종목명(화면에 보이는 그대로)"),
  code: z.string().describe("6자리 종목코드. 화면에 없으면 빈 문자열"),
  qty: z.string().describe("보유수량(화면 글자 그대로)"),
  avgPrice: z.string().describe("평균단가 또는 매입단가(화면 글자 그대로). 없으면 빈 문자열"),
  curPrice: z.string().describe("현재가(화면 글자 그대로). 없으면 빈 문자열"),
  value: z.string().describe("평가금액(화면 글자 그대로). 없으면 빈 문자열"),
});
const HoldingsSchema = z.object({
  rows: z.array(RowSchema),
  note: z.string().describe("잘 안 보이거나 잘린 부분이 있으면 한 문장, 없으면 빈 문자열"),
});
export type PhotoRaw = z.infer<typeof HoldingsSchema>;

const PHOTO_PROMPT = [
  "이 사진은 한국 증권사 앱의 잔고(보유 종목) 화면입니다.",
  "보이는 종목을 한 줄씩 모두 옮겨 적어 주세요. 숫자는 화면 글자 그대로 적고, 계산하거나 추측해서 채우지 마세요.",
  "보이지 않는 칸은 빈 문자열로 두세요. 합계·예수금·현금 줄은 넣지 마세요.",
].join("\n");

/** AI가 읽은 글자를 가져오기 행으로(숫자 정리·코드 정규화). 수량이 없는 줄은 뺀다. 순수 함수. */
export function photoRowsToImport(raw: PhotoRaw): ImportRow[] {
  const out: ImportRow[] = [];
  for (const r of raw.rows) {
    const qty = parseNumber(r.qty);
    if (!r.name.trim() || qty === null || qty <= 0) continue;
    out.push({
      code: normalizeCode(r.code),
      name: r.name.trim(),
      qty,
      avgPrice: parseNumber(r.avgPrice) ?? 0,
      curPrice: parseNumber(r.curPrice),
      value: parseNumber(r.value),
    });
  }
  return out;
}

export type ImageType = "image/png" | "image/jpeg" | "image/webp" | "image/gif";

export class AiError extends Error { override name = "AiError"; }

/** 사진(base64)에서 종목 표 읽기. 키 값은 오류 문구에 절대 넣지 않는다. */
export async function readHoldingsFromImage(client: AiClient, base64: string, mediaType: ImageType): Promise<{ rows: ImportRow[]; note: string }> {
  let res;
  try {
    res = await client.beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 16000,
      betas: BETAS,
      fallbacks: "default",
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } },
          { type: "text", text: PHOTO_PROMPT },
        ],
      }],
      output_config: { format: betaZodOutputFormat(HoldingsSchema) },
    });
  } catch (e) {
    throw new AiError(friendlyError(e));
  }
  if (res.stop_reason === "refusal") throw new AiError("이 사진은 읽을 수 없었어요. 다른 사진이나 엑셀·붙여넣기를 써 주세요.");
  const parsed = res.parsed_output as PhotoRaw | null | undefined;
  if (!parsed) throw new AiError("표를 찾지 못했어요. 잔고 화면이 잘 보이게 다시 찍어 주세요.");
  return { rows: photoRowsToImport(parsed), note: parsed.note };
}

// ── ② 쉬운 말로 다시 쓰기 ────────────────────────────────────

/** 문장 속 숫자 목록(쉼표 제거). "4,200만 원·84%" → ["4200", "84"] */
export function numbersIn(text: string): string[] {
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((s) => s.replace(/,/g, ""));
}

/** AI 문장에 원래 문장에 없던 숫자가 하나라도 있으면 false(숫자를 새로 만들거나 바꾼 것) */
export function keepsNumbers(original: string, rewritten: string): boolean {
  const allowed = new Set(numbersIn(original));
  return numbersIn(rewritten).every((n) => allowed.has(n));
}

const PLAIN_SYSTEM = [
  "당신은 은퇴를 앞둔 사람에게 연금 계산 결과를 설명하는 도우미입니다.",
  "받은 문장을 쉬운 우리말 한두 문장으로 다시 써 주세요.",
  "숫자·단위·날짜는 받은 그대로만 쓰고, 새 숫자를 만들거나 계산하지 마세요.",
  "무엇을 사거나 팔라고 권하지 말고, 결과만 설명하세요. 다시 쓴 문장만 답하세요.",
].join("\n");

/** 규칙 문장 → 쉬운 말. 숫자가 바뀌었거나 실패하면 규칙 문장을 그대로 돌려준다. */
export async function explainInPlainWords(client: AiClient | null, rule: string): Promise<{ text: string; byAi: boolean }> {
  if (!client) return { text: rule, byAi: false };
  try {
    const res = await client.beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 2000,
      betas: BETAS,
      fallbacks: "default",
      system: PLAIN_SYSTEM,
      messages: [{ role: "user", content: rule }],
    });
    if (res.stop_reason === "refusal") return { text: rule, byAi: false };
    const text = res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("").trim();
    if (!text || text.length > rule.length * 3 || !keepsNumbers(rule, text)) return { text: rule, byAi: false };
    if (/사세요|파세요|매수하세요|매도하세요/.test(text)) return { text: rule, byAi: false };
    return { text, byAi: true };
  } catch {
    return { text: rule, byAi: false };
  }
}

/** 사용자에게 보여 줄 오류 문구(키·응답 원문은 넣지 않는다) */
export function friendlyError(e: unknown): string {
  const status = (e as { status?: number } | null)?.status;
  if (status === 401 || status === 403) return "키가 맞지 않아요. 설정에서 키를 다시 넣어 주세요.";
  if (status === 429) return "잠시 요청이 많아요. 조금 뒤 다시 해 주세요.";
  if (status === 413) return "사진이 너무 커요. 화면 일부만 잘라서 올려 주세요.";
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "인터넷에 연결되어 있지 않아요.";
  return "AI 연결이 잘 안 됐어요. 엑셀·붙여넣기·직접 입력을 써 주세요.";
}
