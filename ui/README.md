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

개발 서버의 가짜 데이터는 데모 모드가 켜져 있고, 주제는 프론트엔드, 상태는 생각 중이다. 광고 카드의 열기, 왜 이 광고, 5초 진행, 포인트의 교환 신청(안내만), 설정의 최저 단가·차단 주제·데모 모드·서버 주소를 눌러 볼 수 있다. 생성 중 시뮬레이션에서 주제를 고르고 실행하거나 중지한다.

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

`pnpm verify` 는 단위 테스트, 빌드 산출물의 스크립트 검사, `vite preview` 위 헤드리스 크롬 스크린샷(`screens/sidepanel.png`, `screens/sidepanel-nowebgl.png`, `screens/options.png`, `screens/onboarding.png`)을 수행한다. WebGL2 를 막은 화면에서도 지금·열기 문구가 남는지 본다. `pnpm build` 를 먼저 실행해야 한다.

## 확장에 넣기

`scripts/install-into-extension.sh` 는 `ui/dist` 를 `extension/ui/` 로 복사한다. `manifest.json` 은 수정하지 않는다. 통합 담당이 빌드 뒤에 실행한다.

복사 후 `extension/manifest.json` 에서 경로만 바꾼다.

- `side_panel.default_path` 를 `ui/sidepanel.html` 로
- `options_ui` 를 추가하고 `page` 를 `ui/options.html` 로. 예: `{ "page": "ui/options.html", "open_in_tab": true }`
- 첫 실행 동의 페이지는 확장 페이지로 `chrome.runtime.getURL('ui/onboarding.html')` 을 연다

화면 파일은 확장 페이지로 로드되므로 `web_accessible_resources` 에 넣을 필요가 없다. 산출물에 인라인 스크립트가 없어 확장의 스크립트 정책과 맞다.

## 라이선스

Liquid Glass 파일 고지는 `THIRD_PARTY.md` 에 있다.
