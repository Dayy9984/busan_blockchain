너는 부산 블록체인 해커톤 제출용 MVP를 만드는 작업자다. 먼저 /Users/qts/solana_hakbin/SPEC.md 전체와 shared/ 폴더(이미 완성됨, 수정 금지)를 읽어라.
규칙:
- 네 담당 폴더만 수정한다. 다른 폴더(특히 shared/, 다른 작업자 폴더)는 읽기만 한다.
- 프롬프트 원문은 절대 기기 밖으로 보내거나 디스크에 저장하지 않는다.
- 사용자에게 보이는 문구는 한국어.
- 비용이 드는 외부 API 호출 금지. 솔라나는 devnet만.
- 끝나면 담당 폴더에 README.md(설치·실행·데모 방법)와 동작 확인 스크립트/테스트를 두고, 실제로 실행해서 통과를 확인한 뒤 마지막에 무엇을 만들었고 무엇이 검증됐는지 짧게 보고한다.
- git commit 하지 않는다.
담당: extension/ (크롬 확장, Manifest V3, 빌드 도구 없이 순수 JS ES 모듈).
SPEC.md의 "크롬 확장" 절을 구현하라.
- shared/의 classify.js, taxonomy.js, pickAd.js, ads.sample.json은 확장 폴더 안으로 복사하는 스크립트(extension/scripts/sync-shared.sh)를 만들어 extension/lib/에 복사해서 쓴다(크롬 확장은 폴더 밖 파일을 못 읽음).
- chatgpt.com, claude.ai, gemini.google.com 각각 생성 중 감지 로직: 사이트별 선택자 후보 여러 개(예: ChatGPT의 stop 버튼 data-testid, aria-label에 "Stop"/"중지"/"응답 중지", Claude의 stop 버튼, Gemini의 stop 아이콘)와 대체 휴리스틱(마지막 응답 영역 텍스트가 계속 늘어나는지). 선택자가 깨져도 확장이 죽지 않게.
- 사용자 입력은 전송 버튼/Enter 시점에 입력창 텍스트를 읽어 classify만 하고 버린다. 결과 category만 백그라운드로.
- chrome.sidePanel 사용. 사이드 패널 UI: 상태(대기/AI 생각 중), 광고 카드, "왜 이 광고?"(카테고리 이름 + '기기 안에서 판단, 대화 내용은 전송되지 않음'), 오늘/누적 포인트, 5초 진행 막대, 동의 화면, 설정(최저 단가, 차단 카테고리, 시간당 최대, 서버 주소, 데모 모드).
- 서버 http://localhost:8787 (설정 가능). 실패 시 로컬 저장소에 포인트 기록 + 재전송 큐.
- 데모 모드 버튼 "생성 중 시뮬레이션(주제 선택)" 으로 서버·AI 사이트 없이도 시연 가능.
- 디자인: 깔끔한 밝은 회색 배경, 코발트(#2E58BD) 강조 한 색, Pretendard 계열 시스템 폰트, 둥근 모서리 최소.
- 테스트: node로 돌 수 있는 단위 테스트(감지 휴리스틱 함수, 포인트 계산, 큐) + manifest 검증 스크립트. 가능하면 Playwright 없이도 되는 수준으로.
