// S10 성능: 첫 화면 2초 안(캐시 있음, 두 번째 열기), 자동완성 200ms 안.
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// 다른 시험과 동시에 돌면 이 PC가 바빠 느려질 수 있어 두 번까지 다시 잰다(혼자 돌리면 0.3초 안팎).
test.describe.configure({ retries: 2 });

test("첫 화면이 2초 안에 뜬다(캐시 있음)", async ({ page }) => {
  // 내 데이터 한 계좌를 넣어 두고
  await open(page, "#/holdings/import");
  await page.getByTestId("import-new-account").click();
  await page.getByRole("button", { name: "붙여넣기" }).click();
  await page.getByTestId("paste-box").fill("종목명\t종목코드\t보유수량\t평균단가\nTIGER 미국배당다우존스\t458730\t1000\t13,000");
  await page.getByRole("button", { name: "읽기" }).click();
  await page.getByTestId("apply-replace").click();
  await page.goto("./#/goal");
  await expect(page.getByTestId("net-monthly")).toHaveText(/\d+만 원/);
  // 두 번째 열기(서비스 워커·브라우저 캐시가 있는 상태)
  const t0 = Date.now();
  await page.reload();
  await expect(page.getByTestId("net-monthly")).toHaveText(/\d+만 원/);
  const ms = Date.now() - t0;
  console.log(`첫 화면: ${ms}ms`);
  expect(ms).toBeLessThan(2000);
});

test("자동완성이 200ms 안에 나온다", async ({ page }) => {
  await open(page, "#/explore/find");
  const box = page.locator("input[role=combobox]");
  await expect(box).toBeVisible();
  await box.fill("타");
  await expect(page.getByRole("listbox").getByRole("option").first()).toBeVisible();
  // 입력 → 목록 바뀜까지(브라우저 안에서 잰다)
  const ms = await page.evaluate(async () => {
    const input = document.querySelector<HTMLInputElement>("input[role=combobox]")!;
    const list = document.querySelector("[role=listbox]")!;
    const before = list.textContent;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const t0 = performance.now();
    setter.call(input, "타이거 미국배당");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise<void>((ok) => {
      const check = () => (document.querySelector("[role=listbox]")?.textContent !== before ? ok() : requestAnimationFrame(check));
      check();
    });
    return performance.now() - t0;
  });
  console.log(`자동완성: ${ms.toFixed(0)}ms`);
  expect(ms).toBeLessThan(200);
});
