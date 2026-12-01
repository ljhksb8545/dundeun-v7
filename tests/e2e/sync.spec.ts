// S8 화면 시험: 구글 클라이언트 ID 없이 빌드하면 "설정 전"이고 구글로 아무 요청도 하지 않는다.
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test("클라이언트 ID가 없으면 동기화는 설정 전", async ({ page }) => {
  let google = 0;
  await page.route(/www\.googleapis\.com|accounts\.google\.com/, (r) => { google++; return r.abort(); });
  await open(page, "#/settings");
  await expect(page.getByTestId("sync-status")).toContainText("설정 전");
  await expect(page.getByTestId("sync-connect")).toHaveCount(0);
  expect(google).toBe(0);
});
