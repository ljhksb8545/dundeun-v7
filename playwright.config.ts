// 화면 시험: 휴대폰(390×844)·PC(1440×900). 설치된 Edge로 돌린다(브라우저를 따로 받지 않음).
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  workers: 4,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4173", channel: "msedge", locale: "ko-KR", timezoneId: "Asia/Seoul" },
  webServer: { command: "npm run build && npx vite preview --port 4173 --strictPort", url: "http://localhost:4173", reuseExistingServer: true, timeout: 180_000 },
  projects: [
    { name: "phone", use: { viewport: { width: 390, height: 844 }, isMobile: false, hasTouch: true } },
    { name: "pc", use: { viewport: { width: 1440, height: 900 } } },
  ],
});
