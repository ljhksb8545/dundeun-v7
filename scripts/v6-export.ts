// v6 데이터 가져오기 파일 만들기(S2).
// 이전 데이터 폴더(%USERPROFILE%\.dundeun_pension)의 pension_data.json만 임시 폴더로 복사하고, 복사본을 읽어
// v7 백업 형식 '든든연금_v6에서_가져오기.json'을 바탕화면에 만든다. 원본과 keys.json은 열지 않는다.
// 실행: npx tsx scripts/v6-export.ts
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { convertV6 } from "../src/importers/v6Import";
import { makeBackup, summarize } from "../src/data/backup";

const source = join(homedir(), ".dundeun_pension", "pension_data.json");
if (!existsSync(source)) {
  console.log(`v6 데이터 파일이 없어요: ${source} — 가져올 것이 없으니 건너뜁니다.`);
  process.exit(0);
}
const work = mkdtempSync(join(tmpdir(), "dundeun_v6_copy_"));
const copy = join(work, "pension_data.json");
copyFileSync(source, copy); // 복사본만 읽는다
const raw = JSON.parse(readFileSync(copy, "utf8").replace(/^﻿/, ""));
const { data, notes } = convertV6(raw);
// 바탕화면 위치(OneDrive 바탕화면 포함). 한글 사용자 이름이 깨지지 않게 PowerShell 출력을 UTF-8로 받는다.
let desktop = "";
try {
  desktop = execFileSync("powershell", ["-NoProfile", "-Command",
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetFolderPath('Desktop')"], { encoding: "utf8" }).trim();
} catch { /* 아래 후보 사용 */ }
const candidates = [desktop, join(homedir(), "OneDrive", "Desktop"), join(homedir(), "OneDrive", "바탕 화면"), join(homedir(), "Desktop")];
desktop = candidates.find((dir) => dir && existsSync(dir)) ?? homedir();
const target = join(desktop, "든든연금_v6에서_가져오기.json");
writeFileSync(target, JSON.stringify(makeBackup(data), null, 2), "utf8");
const s = summarize(data);
console.log(JSON.stringify({ target, accounts: s.accounts, holdings: s.holdings, otherAssets: s.otherAssets, total: s.total, notes }, null, 2));
