/// <reference types="vitest/config" />
// 빌드 설정. base를 "./"로 두어 GitHub Pages(하위 주소)와 안드로이드 앱(Capacitor) 모두 같은 결과물을 쓴다.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "icons/apple-touch-icon.png"],
      manifest: {
        name: "든든연금",
        short_name: "든든연금",
        description: "퇴직 후 원금을 지키며 세후 월 수령액을 확인하는 연금 관리 앱",
        lang: "ko",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#F5F6F4",
        theme_color: "#0F5C4D",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // 앱 화면은 미리 저장, 시장 데이터(JSON)는 새 것 우선·안 되면 마지막 값, 글꼴은 캐시 우선.
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        globIgnores: ["data/**"],
        navigateFallback: "index.html",
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes("/data/") && url.pathname.endsWith(".json"),
            handler: "NetworkFirst",
            options: { cacheName: "market-data", networkTimeoutSeconds: 6, expiration: { maxEntries: 2000 } },
          },
          {
            urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com",
            handler: "CacheFirst",
            options: { cacheName: "fonts", expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 900 },
  test: {
    environment: "jsdom",
    include: ["tests/unit/**/*.test.ts", "tests/unit/**/*.test.tsx"],
    setupFiles: ["tests/unit/setup.ts"],
  },
});
