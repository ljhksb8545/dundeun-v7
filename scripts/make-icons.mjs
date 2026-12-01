// 앱 아이콘 만들기: 단순한 도형 SVG를 그려 PNG로 바꾼다(Playwright, 설치된 Edge 사용).
// 실행: node scripts/make-icons.mjs  → public/favicon.svg, public/icons/*.png
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

// 둥근 사각형 + 새싹(대표색 #0F5C4D, 강조 #F2C14E, 바탕 #F5F6F4)
const mark = (rounded) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="${rounded ? 16 : 0}" fill="#0F5C4D"/>
  <path d="M32 50V30" stroke="#F5F6F4" stroke-width="5" stroke-linecap="round"/>
  <path d="M32 33c-9 0-14-6-14-14 9 0 14 6 14 14z" fill="#F2C14E"/>
  <path d="M32 30c0-8 5-13 14-13 0 8-5 13-14 13z" fill="#F5F6F4"/>
</svg>`;
// 마스크용(안드로이드가 둥글게 자르므로 가운데 80% 안에 그림)
const maskable = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="#0F5C4D"/>
  <g transform="translate(6.4 6.4) scale(0.8)">
    <path d="M32 50V30" stroke="#F5F6F4" stroke-width="5" stroke-linecap="round"/>
    <path d="M32 33c-9 0-14-6-14-14 9 0 14 6 14 14z" fill="#F2C14E"/>
    <path d="M32 30c0-8 5-13 14-13 0 8-5 13-14 13z" fill="#F5F6F4"/>
  </g>
</svg>`;

mkdirSync("public/icons", { recursive: true });
writeFileSync("public/favicon.svg", mark(true).trim());
writeFileSync("public/icons/icon.svg", mark(true).trim());

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage();
const shots = [
  ["icon-192.png", 192, mark(true)],
  ["icon-512.png", 512, mark(true)],
  ["maskable-512.png", 512, maskable],
  ["apple-touch-icon.png", 180, mark(false)],
];
for (const [name, size, svg] of shots) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: `public/icons/${name}`, omitBackground: true });
  console.log("만듦", name);
}
await browser.close();
