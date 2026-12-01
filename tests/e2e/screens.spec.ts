// S6 화면 시험: 휴대폰·PC × 밝게·어둡게 × 3화면 + 설정, 빈 상태·샘플 상태, 입력·복원·제안·상세 흐름
import { expect, test } from "@playwright/test";
import { noHorizontalOverflow, open } from "./helpers";

for (const theme of ["light", "dark"] as const) {
  test(`빈 상태와 샘플 상태 — 세 화면·설정 (${theme})`, async ({ page }) => {
    await open(page, "", theme);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.getByTestId("empty-start")).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
    await page.getByTestId("sample-start").click();
    await expect(page.getByTestId("sample-banner")).toBeVisible();
    await expect(page.getByTestId("net-monthly")).toHaveText(/\d+만 원/);
    await expect(page.getByTestId("guard")).toContainText("원금");
    await expect(page.getByTestId("todos")).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
    for (const hash of ["#/holdings", "#/explore", "#/settings"]) {
      await page.goto(`./${hash}`);
      await expect(page.getByTestId("sample-banner")).toBeVisible();
      await page.waitForTimeout(300);
      expect(await noHorizontalOverflow(page), hash).toBe(true);
    }
    await page.goto("./#/holdings");
    await expect(page.getByTestId("family-line")).toContainText("총");
    await expect(page.getByTestId("family-line")).toContainText("월 예상 분배금");
    await expect(page.getByTestId("holding-row").first()).toBeVisible();
    // 샘플 끝내면 다시 빈 상태(샘플은 저장되지 않음)
    await page.getByTestId("sample-banner").getByRole("button", { name: "샘플 끝내기" }).click();
    await page.goto("./#/goal");
    await expect(page.getByTestId("empty-start")).toBeVisible();
  });
}

test("붙여넣기로 넣고 미리보기 → 이 계좌 전체 바꾸기 → 내 목표 계산", async ({ page }) => {
  await open(page, "#/holdings/import");
  await page.getByTestId("import-new-account").click();
  await page.getByRole("button", { name: "붙여넣기" }).click();
  await page.getByTestId("paste-box").fill("종목명\t종목코드\t보유수량\t평균단가\nTIGER 미국배당다우존스\t458730\t1000\t13,000\nTIGER 미국배당다우존스타겟데일리커버드콜\t0008S0\t2,000\t9,000원");
  await page.getByRole("button", { name: "읽기" }).click();
  await expect(page.getByTestId("import-preview")).toContainText("새 종목 2");
  await page.getByTestId("apply-replace").click();
  await expect(page.getByTestId("import-done")).toBeVisible();
  await page.goto("./#/holdings");
  await expect(page.getByTestId("holding-row")).toHaveCount(2);
  await page.goto("./#/goal");
  await expect(page.getByTestId("net-monthly")).toHaveText(/\d+만 원/);
});

test("직접 입력: 한글 운용사명 자동완성 → 수량·평단 → 저장", async ({ page }) => {
  await open(page, "#/holdings/import");
  await page.getByTestId("import-new-account").click();
  await page.getByRole("button", { name: "직접 입력" }).click();
  await page.getByRole("combobox").fill("타이거 미국배당");
  await expect(page.getByRole("listbox").getByRole("option").first()).toContainText("TIGER 미국배당");
  await page.getByRole("combobox").press("Enter");
  await expect(page.getByTestId("manual-picked")).toBeVisible();
  await page.getByLabel("수량").fill("100");
  await page.getByLabel("평균단가(원)").fill("10000");
  await page.getByRole("button", { name: "목록에 넣기" }).click();
  await page.getByTestId("apply-changed").click();
  await expect(page.getByTestId("import-done")).toBeVisible();
});

test("설정: v6 데이터 파일 미리보기 → 바꾸기 → 백업 내보내기", async ({ page }) => {
  await open(page, "#/settings/import");
  const v6 = { version: 6, profile: { birth: "1968-05-01" }, accounts: [{ id: "dc1", name: "미래에셋 DC", type: "DC", cash: 100000, holdings: [{ kind: "ETF", code: "458730", name: "TIGER 미국배당다우존스", qty: 100, avg_price: 12000 }] }] };
  await page.getByTestId("restore-file").setInputFiles({ name: "든든연금_v6에서_가져오기.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(v6)) });
  await expect(page.getByTestId("restore-preview")).toContainText("계좌 1개 · 종목 1개");
  await page.getByTestId("restore-apply").click();
  await page.goto("./#/holdings");
  await expect(page.getByTestId("holding-row")).toHaveCount(1);
  await page.goto("./#/settings");
  const download = page.waitForEvent("download");
  await page.getByTestId("export-backup").click();
  expect((await download).suggestedFilename()).toMatch(/^든든연금_백업_\d{8}_\d{4}\.json$/);
});

test("찾아보기: 견딜 손실 → 3가지 제안(가장 맞음 하나) → 지금과 비교 → ETF 상세", async ({ page }) => {
  await open(page);
  await page.getByTestId("sample-start").click();
  await page.goto("./#/explore");
  for (const id of ["stable", "middle", "growth"]) await expect(page.getByTestId(`suggest-${id}`)).toBeVisible();
  await expect(page.getByText("가장 맞음")).toHaveCount(1);
  await page.getByTestId("compare-middle").click();
  await expect(page.getByTestId("replace")).toContainText("늘릴 것");
  await page.goto("./#/explore/etf/0008S0");
  await expect(page.getByTestId("etf-detail")).toContainText("0008S0");
  await expect(page.getByTestId("dist-history").locator("tbody tr").first()).toBeVisible();
  await expect(page.getByTestId("range52")).toContainText("1년");
  // 단정 표현이 없다
  await expect(page.locator("body")).not.toContainText(/사세요|파세요|매수하세요|매도하세요/);
  await page.goto("./#/explore/plan");
  await expect(page.getByTestId("payout-plan")).toContainText("2031");
  await expect(page.getByTestId("health")).toContainText("피부양자");
  await page.goto("./#/explore/rates");
  await expect(page.getByTestId("rates")).toContainText("가은행");
});
