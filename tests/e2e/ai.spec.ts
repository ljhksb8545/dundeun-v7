// S7 화면 시험: 가짜 키 + Anthropic API 목(mock). 진짜 네트워크로 나가지 않는다.
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("키가 없으면 사진 탭이 없고 규칙 문장이 보인다", async ({ page }) => {
  let called = 0;
  await page.route("https://api.anthropic.com/**", (r) => { called++; return r.abort(); });
  await open(page);
  await page.getByTestId("sample-start").click();
  await expect(page.getByTestId("goal-sentence")).toContainText("예상 세후 월 수령액은");
  await page.goto("./#/holdings/import");
  await expect(page.getByRole("button", { name: "붙여넣기" })).toBeVisible();
  await expect(page.getByRole("button", { name: "사진" })).toHaveCount(0);
  expect(called).toBe(0);
});

test("가짜 키: 사진 → 목록 확인 → 저장, 쉬운 말 설명(숫자 그대로)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("dundeun.anthropicKey", "sk-ant-test-0000"));
  await page.route("https://api.anthropic.com/**", async (route) => {
    const body = route.request().postDataJSON();
    const isPhoto = JSON.stringify(body.messages).includes("\"image\"");
    const text = isPhoto
      ? JSON.stringify({ rows: [{ name: "TIGER 미국배당다우존스", code: "458730", qty: "1,000", avgPrice: "13,000", curPrice: "", value: "" }], note: "" })
      : "쉬운 말: " + String(body.messages[0].content);
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({
      id: "msg_test", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason: "end_turn", stop_sequence: null,
      content: [{ type: "text", text }], usage: { input_tokens: 1, output_tokens: 1 },
    }) });
  });
  await open(page, "#/holdings/import");
  await page.getByTestId("import-new-account").click();
  await page.getByRole("button", { name: "사진" }).click();
  await page.getByTestId("photo-file").setInputFiles({ name: "잔고.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("manual-row").first()).toContainText("TIGER 미국배당다우존스");
  await page.getByTestId("apply-changed").click();
  await expect(page.getByTestId("import-done")).toBeVisible();
  await page.goto("./#/goal");
  await expect(page.getByTestId("goal-sentence")).toContainText("쉬운 말:");
  await expect(page.getByTestId("goal-sentence")).toContainText("숫자는 계산 그대로");
});
