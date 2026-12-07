# 잠깐 화면

크롬 확장의 사이드 패널, 설정, 동의 화면이다. React 19, Vite, Tailwind CSS v4, Liquid Glass.

`chrome` 이 없으면(Vite 개발 서버, 미리보기) `src/bridge.ts` 가 샘플 광고로 동작한다. 확장 안에서는 포트 이름 `jamkkan` 과 `chrome.runtime.sendMessage` 로 `extension/src/protocol.js` 형식의 메시지를 보낸다.

## 설치

```sh
cd ui
pnpm install
```

버전은 `package.json` 에 고정되어 있다.

## 실행

```sh
pnpm dev
```

브라우저에서 연다.

- http://127.0.0.1:5173/sidepanel.html — 사이드 패널. 지금, 포인트, 설정.
- http://127.0.0.1:5173/options.html — 설정만.
- http://127.0.0.1:5173/onboarding.html — 동의.

개발 서버의 가짜 데이터는 데모 모드가 켜져 있고, 주제는 프론트엔드, 상태는 생각 중이다. 광고 카드의 열기, 왜 이 광고, 5초 진행, 포인트의 교환 신청(안내만), 설정의 최저 단가·차단 주제·데모 모드·서버 주소·테스트넷 RPC를 눌러 볼 수 있다. 생성 중 시뮬레이션에서 주제를 고르고 실행하거나 중지한다.

포인트 탭에서 지갑을 만들거나 비밀키를 가져온다. 키는 이 브라우저의 `localStorage`(확장 안에서는 `chrome.storage.local`)에만 있다. 화면의 경고대로 테스트넷 전용이다. 주소 복사, SOL 잔액, 테스트 SOL 받기를 볼 수 있다. 테스트 SOL과 청구 전송은 로컬 검증기(`http://127.0.0.1:18899`)와 공식 devnet·테스트넷에서만 된다.

포인트 청구 서명은 정산 서버 `POST /claim-tx`에 익명 아이디와 지갑 주소만 보내고, 받은 서명 안 된 거래에 지갑으로 서명한 뒤 검증기로 보낸다. `GET /proof/:anonId`의 장부 금액은 전(0.01원)이고, 화면 포인트는 그 값을 100으로 나눈 원이다. 서버나 검증기가 꺼져 있으면 안내 문구만 보이고 화면은 유지된다. 주소만 보려면 `sidepanel.html?tab=points`를 연다.

## 빌드

```sh
pnpm build
```

결과물은 `ui/dist/` 다. `sidepanel.html`, `options.html`, `onboarding.html` 과 상대 경로 스크립트만 있다. 인라인 스크립트와 `eval` 은 넣지 않는다.

## 확인

```sh
pnpm test
pnpm verify
```

`pnpm verify` 는 단위 테스트, 빌드 산출물의 스크립트 검사, `vite preview` 위 헤드리스 크롬 스크린샷(`screens/sidepanel.png`, `screens/sidepanel-nowebgl.png`, `screens/options.png`, `screens/onboarding.png`, `screens/wallet.png`)을 수행한다. WebGL2 를 막은 화면에서도 지금·열기 문구가 남는지 본다. `wallet.png` 는 서버 없이 포인트 탭의 지갑·청구 버튼이 보이는지 확인한다. `pnpm build` 를 먼저 실행해야 한다.

## 확장에 넣기

`scripts/install-into-extension.sh` 는 `ui/dist` 를 `extension/ui/` 로 복사한다. `manifest.json` 은 수정하지 않는다. 통합 담당이 빌드 뒤에 실행한다.

복사 후 `extension/manifest.json` 에서 경로만 바꾼다.

- `side_panel.default_path` 를 `ui/sidepanel.html` 로
- `options_ui` 를 추가하고 `page` 를 `ui/options.html` 로. 예: `{ "page": "ui/options.html", "open_in_tab": true }`
- 첫 실행 동의 페이지는 확장 페이지로 `chrome.runtime.getURL('ui/onboarding.html')` 을 연다

화면 파일은 확장 페이지로 로드되므로 `web_accessible_resources` 에 넣을 필요가 없다. 산출물에 인라인 스크립트가 없어 확장의 스크립트 정책과 맞다.

## 라이선스

Liquid Glass 파일 고지는 `THIRD_PARTY.md` 에 있다.
