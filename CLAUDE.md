# 든든연금 v7 — 프로젝트 규칙

전체 명세는 `DUNDEUN_V7.md`, 진행 기록은 `PROGRESS.md`. 이전 파이썬판 `C:\dev\dundeun-pension`은 **읽기 전용 참고**(고치거나 지우지 않는다).

## 목적 (이것만 본다)
"2030년 12월 말 퇴직 후, 원금을 깎지 않으면서 세후 월 500만 원을 받을 수 있나?"에 바로 답한다. 도움이 안 되는 기능은 만들지 않는다. 기능은 더하기보다 빼는 쪽을 먼저 생각한다.

## 기술 스택 (바꾸지 않는다)
Vite + React + TypeScript, zustand(작은 상태), Dexie(IndexedDB), uPlot(차트), SheetJS(엑셀, CDN 패키지 0.20.3), vite-plugin-pwa, Capacitor(안드로이드, APK는 GitHub Actions에서 빌드), Vitest(계산·파서), Playwright(화면, 설치된 Edge 사용), GitHub Actions(데이터 수집·배포), GitHub Pages.

## 폴더
- `src/app` 틀·라우팅(#주소)·테마 / `src/screens` Goal·Holdings·Explore·Settings / `src/components` 공용 화면 조각
- `src/domain` **순수 계산**(tax, income, returns, guard, portfolio, withdrawal) — 화면과 분리, 단위 테스트 필수
- `src/data` db(Dexie)·backup·sync(구글 드라이브)·market(JSON 캐시) / `src/importers` 엑셀·붙여넣기·수동·v6·사진
- `src/config` taxRules.ts(출처·확인일 주석 필수)·assumptions.ts·brands.ts
- `public/data` Actions가 매일 만드는 JSON / `scripts` 수집·아이콘 스크립트 / `tests/unit`·`tests/e2e`

## 화면 원칙
- 메뉴 3개(내 목표·내 종목·찾아보기)만. 설정은 오른쪽 위 톱니바퀴 하나. 메뉴를 늘리지 않는다.
- 한 화면에 큰 숫자 하나 + 카드 3~4개. 표는 펼쳐야 보이게. 쉬운 말("실제 수익", "최악일 때 손실").
- 색은 `src/app/theme.css` 변수만 쓴다. 밝게/어둡게 두 가지. 글자 대비 4.5:1 이상, 터치 44px 이상, 선 아이콘(SVG), 이모지 금지.
- 휴대폰: 아래 탭 3개. PC(900px 이상): 왼쪽 세로 메뉴, 카드 2열.

## 금지
- "사세요/파세요/추천/매수/매도" 같은 단정 표현. 제안에는 항상 "과거 자료 기준 참고 정보이며 수익을 보장하지 않아요".
- 세율·한도 숫자를 기억으로 쓰기(웹 검색으로 확인 → taxRules.ts 주석과 PROGRESS.md에 출처·확인일).
- 사용자 실제 데이터(%USERPROFILE%\.dundeun_pension) 원본 열기·고치기. 가져오기는 임시 복사본만, keys.json은 열지 않는다.
- 인증키를 사용자에게 묻거나 로그·화면·커밋에 남기기. 키는 GitHub Secrets(DATA_GO_KR_KEY, FSS_KEY)와 사용자 기기 설정에만.
- 개인 데이터를 저장소에 넣기.

## 시험
- `npm test` (Vitest: 계산·파서·저장), `npm run test:e2e` (Playwright: 휴대폰 390×844·PC 1440×900, 밝게·어둡게).
- `npm run build` 통과. 계산 로직을 바꾸면 해당 단위 테스트를 먼저 고치거나 추가한다.
- 코드 주석은 한글. 단계마다 PROGRESS.md 갱신 → 테스트 → 커밋 → `git tag v7-sN`.
