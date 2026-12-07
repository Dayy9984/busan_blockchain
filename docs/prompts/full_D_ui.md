너는 부산 블록체인 해커톤 제출용 MVP를 만드는 작업자다. 먼저 /Users/qts/solana_hakbin/SPEC.md 전체와 shared/ 폴더(이미 완성됨, 수정 금지)를 읽어라.
규칙:
- 네 담당 폴더만 수정한다. 다른 폴더(특히 shared/, 다른 작업자 폴더)는 읽기만 한다.
- 프롬프트 원문은 절대 기기 밖으로 보내거나 디스크에 저장하지 않는다.
- 사용자에게 보이는 문구는 한국어.
- 비용이 드는 외부 API 호출 금지. 솔라나는 devnet만.
- 끝나면 담당 폴더에 README.md(설치·실행·데모 방법)와 동작 확인 스크립트/테스트를 두고, 실제로 실행해서 통과를 확인한 뒤 마지막에 무엇을 만들었고 무엇이 검증됐는지 짧게 보고한다.
- git commit 하지 않는다.
담당: ui/ 폴더만 (새로 만든다). extension/ 은 다른 작업자가 지금 만들고 있으니 읽기만 하고 절대 수정하지 마라.

목표: 크롬 확장의 사이드 패널·설정·동의 화면 UI를 Liquid Glass UI(https://github.com/bilalgursen/liquid-glass, MIT)로 만든다.
- React 19 + Vite + Tailwind CSS v4 + `@/` 별칭. 결과물은 크롬 MV3 확장 페이지로 쓰이므로: 인라인 스크립트 금지, eval 금지, 상대 경로 base('./'), 여러 진입점(sidepanel.html, options.html, onboarding.html).
- liquid-glass 컴포넌트는 저장소의 src/components/liquid-glass/ 에서 필요한 파일만 **그대로 복사**한다(직접 다시 구현하지 말 것). 저장소의 skills/liquid-glass/SKILL.md 와 llms.txt(https://liquidglass.onemorethink.dev/llms.txt)를 먼저 읽어라. 라이선스 고지를 ui/THIRD_PARTY.md 에 남긴다.
- 의존성은 정확한 버전으로 고정하고, 새로 추가하는 패키지는 가능하면 배포된 지 7일 지난 버전을 쓴다(`npm view <pkg> time`으로 확인). @ui-sdk/core·@ui-sdk/react는 liquid-glass 저장소가 쓰는 버전과 맞춘다.
- 화면:
  1) 사이드 패널: 상단 GlassTabs(지금 · 포인트 · 설정). '지금' 탭: 상태(대기 / AI 생각 중 — 은은한 움직임), GlassCard 광고 카드(광고주, 제목, 본문, GlassButton '열기'), GlassBadge 주제 이름, 5초 진행 표시, '왜 이 광고?' GlassPopover(주제 이름 + "기기 안에서 판단했고 대화 내용은 전송되지 않음"). '포인트' 탭: 오늘·누적 포인트(숫자 애니메이션), 교환까지 남은 포인트(5,000P), GlassSlideToConfirm '교환 신청'(MVP는 안내만). '설정' 탭: RangeSlider 최저 단가(노출 1회 0~30원), 차단 주제 Checkbox 목록, Switch 데모 모드, 서버 주소 입력.
  2) 동의 화면: 광고 수신 동의, 무엇을 수집하지 않는지 3줄, GlassActionButton '동의하고 시작'.
  3) 데모 모드: '생성 중 시뮬레이션' GlassSelect로 주제 고르고 실행.
- 배경은 GlassCard의 굴절이 보이도록 은은한 그라디언트+흐릿한 도형. 한국어 문구. 사이드 패널 폭 360~420px 기준.
- 데이터 연동: extension/src/protocol.js 를 읽고 그 메시지 형식으로 chrome.runtime.sendMessage / onMessage 사용. chrome API가 없는 환경(vite dev)에서는 가짜 데이터로 동작하는 어댑터(ui/src/bridge.ts)를 둔다.
- 빌드: `pnpm build` → ui/dist/. 그리고 ui/scripts/install-into-extension.sh 를 만들되 **실행하지는 말 것**(나중에 통합 담당이 실행). 이 스크립트는 ui/dist를 extension/ui/로 복사하고 manifest 수정 방법을 README에 적는다.
- 검증: pnpm build 성공, vite preview 상태에서 크롬 headless로 sidepanel.html 스크린샷(ui/screens/*.png) 찍어 확인. WebGL2가 안 되면 대체 스타일로 떨어지는지 확인.
