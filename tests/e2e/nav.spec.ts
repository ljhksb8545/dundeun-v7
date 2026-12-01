// S1: 휴대폰은 아래 탭, PC는 왼쪽 메뉴로 세 화면 + 설정 이동
import { expect, test } from "@playwright/test";
import { useFixtureMarket } from "./helpers";

test("탭 이동과 설정", async ({ page }, info) => {
  await useFixtureMarket(page);
  await page.goto("./");
  await expect(page.locator("h1")).toHaveText("내 목표");
  const menu = info.project.name === "phone" ? page.locator("nav.tabbar") : page.locator("nav.sidenav");
  await expect(menu).toBeVisible();
  for (const [tab, title] of [["holdings", "내 종목"], ["explore", "찾아보기"], ["goal", "내 목표"]] as const) {
    await menu.locator(`button[data-tab="${tab}"]`).click();
    await expect(page.locator("h1")).toHaveText(title);
    await expect(page.locator(`[data-screen="${tab}"]`)).toBeVisible();
    await expect(menu.locator(`button[data-tab="${tab}"]`)).toHaveAttribute("aria-current", "page");
  }
  await page.getByTestId("open-settings").click();
  await expect(page.locator("h1")).toHaveText("설정");
  await page.getByRole("button", { name: "어둡게" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  // 메뉴는 3개뿐
  await expect(menu.locator("button.tab")).toHaveCount(3);
});
