// 화면 시험 공통: 시장 자료를 고정된 시험 자료로 바꿔 주고(오늘 시장과 상관없게), 테마를 정한다.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";

const FIX = join(process.cwd(), "tests", "e2e", "fixtures", "market");

export async function useFixtureMarket(page: Page): Promise<void> {
  await page.route(/\/data\/.*\.json/, async (route) => {
    const path = new URL(route.request().url()).pathname.split("/data/")[1];
    const file = join(FIX, path);
    if (existsSync(file)) await route.fulfill({ contentType: "application/json", body: readFileSync(file, "utf8") });
    else await route.fulfill({ status: 404, body: "" });
  });
}

export async function open(page: Page, hash = "", theme: "light" | "dark" = "light"): Promise<void> {
  await useFixtureMarket(page);
  await page.addInitScript((t) => localStorage.setItem("dundeun.theme", t), theme);
  await page.goto(`./${hash}`);
}

/** 가로로 넘치는 곳이 없는지(휴대폰에서 글자·표가 화면 밖으로 나가 페이지가 옆으로 밀리면 안 됨) */
export async function noHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}
