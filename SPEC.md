# 잠깐 (Jamkkan) — AI 대기 시간 광고 네트워크 MVP 명세

부산 블록체인 해커톤 2026 · 2번 트랙(Solana Venture) 제출용. 마감 2026-12-09.

## 한 줄
AI(ChatGPT·Claude·Gemini 웹, Claude Code CLI)가 답을 생성하는 동안, 우리 화면(크롬 확장 사이드 패널, Claude Code 상태 표시줄)에 지금 하는 일과 맞는 광고를 띄우고, 광고비 60%를 사용자에게 포인트로 돌려줌. 정산 장부는 솔라나.

## 절대 원칙 (모든 모듈 공통)
1. **프롬프트 원문은 기기 밖으로 나가지 않음.** 서버로 보내는 것은 `campaignId`, `surface`, `anonId`, `ts`, `nonce`뿐. 주제 분류 결과(category)도 서버로 보내지 않음.
2. 주제 분류와 광고 선택은 **기기 안에서** 함. 서버는 전체 광고 목록(`GET /ads`)을 통째로 내려주고, 기기가 고름. (Brave 광고와 같은 방식)
3. 남의 화면에 광고를 끼워 넣지 않음. 크롬은 **확장 자체 사이드 패널**, CLI는 **Claude Code 공식 `statusLine`**. 프로그램 파일 패치 금지.
4. 보상은 포인트(1P = 1원). 코인을 사용자에게 주지 않음.

## 공용 주제 분류표 (`shared/taxonomy.json`)
코드: 이름: 키워드(한/영). 최소 20개. 예:
- `dev.frontend` 프론트엔드: react, next.js, css, tailwind, 컴포넌트
- `dev.backend` 백엔드: api, server, express, fastapi, spring, db
- `dev.infra` 인프라·클라우드: docker, kubernetes, aws, 배포, ci
- `dev.data` 데이터·AI: pandas, pytorch, llm, 모델, 학습
- `dev.mobile` 모바일: ios, android, swift, kotlin, flutter
- `dev.web3` 블록체인: solana, anchor, 지갑, 스마트컨트랙트
- `career.job` 취업·이직: 이력서, 자기소개서, 면접, 채용, resume
- `study.exam` 공부·시험: 토익, 시험, 요약, 과제, 논문
- `travel` 여행: 여행, 항공, 호텔, 일정, 부산
- `biz.marketing` 마케팅: 광고, 카피, 마케팅, seo
- `biz.finance` 재무·세금: 세금, 회계, 엑셀, 연말정산
- `life.food` 음식·요리: 레시피, 맛집, 요리
- `life.health` 건강·운동: 운동, 다이어트, 수면
- `shopping` 쇼핑: 추천, 비교, 가격, 구매
- `writing` 글쓰기: 블로그, 보고서, 번역, 이메일
- `design` 디자인: figma, 로고, ui, ux
- `legal` 법률: 계약서, 법, 소송
- `edu.kids` 육아·교육: 아이, 육아, 초등
- `game` 게임: 게임, 스팀, 롤
- `general` 일반: (기본값)

분류 함수 `classify(text) -> {category, score}`: 키워드 가중치 점수 최고값, 동점·0점이면 `general`. 순수 함수, 의존성 없음.
JS 구현은 `shared/classify.js` (ESM, 브라우저와 Node 모두에서 동작).

## 광고 목록 형식 (`GET /ads` 응답, 오프라인용 `shared/ads.sample.json`)
```json
[{ "id": "c_wanted_fe", "advertiser": "원티드", "category": "career.job",
   "categories": ["career.job","dev.frontend"],
   "title": "프론트엔드 개발자 채용 32건", "body": "React 3년 이상, 부산·원격 가능",
   "url": "https://example.com/?c=c_wanted_fe", "bidCpmKrw": 12000, "cpcKrw": 400,
   "surfaces": ["web","cli"], "blocked": false }]
```
샘플 광고 최소 15개(부산 IT 기업 채용, 클라우드 크레딧, 개발 강의, 부산 관광·청년 정책 등). 실제 회사 이름은 "예시" 표기 또는 가상 이름.

## 광고 선택 (기기 안)
`pickAd(ads, category, prefs, history)`:
- `prefs`: `{ floorKrwPerView, blockedCategories[], maxPerHour }`
- 후보 = surface 맞고, 차단 카테고리 아님, 노출당 단가(낙찰가/1000) ≥ floor
- 카테고리 일치 우선 → 입찰가 높은 순 → 최근 10분 내 본 광고 제외
- 코인 리딩방·도박·대출 카테고리는 기본 차단

## 단가 결정 — 카테고리 실시간 입찰 경매 (`shared/auction.js`)
- 캠페인은 노출 단가를 직접 정하지 않고 `bidCpmKrw`로 입찰한다.
- 같은 카테고리를 노리는 캠페인끼리 경쟁. **낙찰가 = 경쟁 캠페인의 최고 입찰가(차상위가)**, 자기 입찰가를 넘지 않는다.
- 경쟁이 없으면 최저가(floor) 5,000원.
- 카테고리 수요(경쟁 입찰 수·입찰가)가 높을수록 낙찰가가 오르고, 어떤 가격이든 배분 비율 60·20·20은 동일.
- `applyAuction(ads)`이 각 캠페인에 `auction: { bidCpmKrw, clearCpmKrw, rivalCount }`를 붙인다. 서버 `/ads`·대시보드·CLI 오프라인 경로 모두 같은 함수를 쓴다.

## 노출 인정 규칙
- 웹: 사이드 패널이 보이는 상태에서 광고가 5초 이상 유지 + AI 생성 중이었음
- CLI: 상태 표시줄 노출은 낮은 단가, 클릭(링크 열기 `jamkkan open`)은 cpc
- 사람당 하루 상한 300P

## 포인트 계산 (1P = 1원)
- 노출 1회 광고비 = 낙찰가(clearCpmKrw) / 1000. 분배: 사용자 60% · 광고 자리 제공자 20% · 운영 20%
- 예: 낙찰가 11,000원 → 노출당 11원 → 사용자 6.6P
- 클릭: cpcKrw × 60%
- 5,000P부터 교환(기프티콘, AI 구독료 지원) — 서버 `/exchange` 구현, 모의 쿠폰 코드(대행사 API는 연동 지점만)

## 국내 트랙 — 원화 회계·선불업 규제 해소 (MVP 수준 구현)
- 원화 카드·계좌 결제: `POST /payments/charge` 모의 PG 어댑터. 토스페이먼츠 연동 시 `server/src/payments.mjs` 의 charge 하나만 교체
- 세금계산서: 결제 성공 시 국세청 필드 구조(공급가액 = 결제액 ÷ 1.1, 세액 10%)로 자동 발행 레코드. 국세청 전송은 미구현
- 백엔드 에스크로: 예치 → 캠페인 예산 배정 → 정산 시 소진액 차감. 배분 60·20·20은 포인트 분배와 동일 (`server/src/escrow.mjs`)
- 유저 충전금 0원 · 무상 리워드 포인트 — 유저는 돈을 넣지 않고, 쿠폰 재원은 광고비의 사용자 풀에서 나가므로 선불업 등록 대상 제외 구조
- 공통 온체인 무결성: 모든 정산 구간의 머클 루트를 솔라나에 기록(post_epoch + 메모), 국내외 동일

## 해외 · SDK 트랙 — USDC 즉시 정산 뼈대 (MVP 수준 구현)
- 에스크로 컨트랙트: 캠페인 예치금은 프로그램 소유 PDA에 잠긴다(create_campaign). `distribute` 명령이 정산액 중 파트너 20%·운영 20%를 즉시 지급 — 로컬넷 e2e에서 잔액 변화로 검증
- 사용자 몫은 에스크로에 남겨 청구 지급 재원으로 쓰는 구조. 실서비스는 SPL USDC 잔고·전송으로 교체(미구현, 네이티브 SOL로 메커니즘 검증)
- 수수료 운영사 대납 · 유저 가스비 0원: 구현·devnet 검증 완료
- 글로벌 셀프서브(광고주 등록 UI): 미구현

## 서버 (`server/`, Node 22 + Hono 또는 express, SQLite 또는 JSON 파일)
- `GET /ads` 광고 목록
- `POST /impressions` `{anonId, campaignId, surface, kind: "view"|"click", ts, nonce}` → 중복 nonce 거부, 하루 상한 적용, 포인트 적립
- `GET /balance/:anonId`
- `POST /settle` 지난 구간 노출 묶음 → 사용자별 포인트 Merkle 루트 계산 → 솔라나 기록 → `{epoch, root, totals, signature}`
- `GET /epochs` 정산 기록 목록 (서명, 탐색기 링크)
- `GET /dashboard` 간단한 HTML: 캠페인별 노출 수·지출, 분배 합계, 정산 기록. **카테고리별 집계는 50건 미만이면 "기타"로 묶음**
- 포트 47800. CORS 허용(확장에서 호출).

## 솔라나 (`solana/`)
1차 목표: Anchor 프로그램 `jamkkan`:
- `create_campaign(budget, cpm, bond)` 광고비·보증금 예치
- `post_epoch(epoch, merkle_root, user_total, provider_total, ops_total)` 정산 루트 기록
- `claim(epoch, amount, proof)` (포인트 장부 확정 기록, 토큰 이동 없음)
- `Params { user_bps: 6000, provider_bps: 2000, ops_bps: 2000, daily_cap: 300 }` + `vote/propose` (세 그룹 각각 과반)
대체안(도구 설치 실패 시): `@solana/web3.js`로 devnet에 Memo 프로그램 거래 기록(`jamkkan:v1:epoch=..:root=..:u=..:p=..:o=..`). 서버 `/settle`이 이것을 호출.
블록체인에 올리지 않는 것: 프롬프트, 카테고리, 방문 기록, 신원. `anonId`도 원문 대신 sha256 해시만 Merkle 잎에 사용.

## 크롬 확장 (`extension/`, Manifest V3, 빌드 도구 없이 순수 JS)
- 콘텐츠 스크립트: `chatgpt.com`, `claude.ai`, `gemini.google.com`
  - 생성 중 감지: 중지 버튼/스트리밍 표시 유무를 MutationObserver로 감시 (사이트별 선택자 + 대체 휴리스틱)
  - 마지막 사용자 입력 텍스트를 **기기 안에서** `classify()` → 결과를 `chrome.runtime.sendMessage`로 백그라운드에 전달(원문은 전달하지 않음)
- 백그라운드(service worker): 광고 목록 캐시(서버 실패 시 `ads.sample.json`), `pickAd`, 사이드 패널에 표시 지시, 5초 유지 확인 후 `/impressions` 보고
- 사이드 패널: "AI가 생각 중…" + 광고 카드(광고주, 제목, 본문, 열기 버튼), 오늘 포인트, 누적 포인트, "왜 이 광고?"(카테고리 이름만 표시, 기기 안에서 판단했다는 안내)
- 옵션: 최저 단가, 차단 카테고리, 시간당 최대 횟수, 서버 주소
- 데모 모드: 서버 없이도 동작, 수동 "생성 중 시뮬레이션" 버튼
- 첫 실행 시 광고 수신 동의 화면

## CLI (`cli/`, Node 22, 의존성 최소)
- `jamkkan install` : `~/.claude/settings.json`에 `statusLine`(command) 과 `hooks.UserPromptSubmit`/`hooks.Stop` 등록(기존 설정 병합, 백업 생성)
- `hooks/prompt-submit`: stdin JSON의 `prompt`를 기기 안에서 classify → `~/.jamkkan/state.json`에 `{thinking: true, category, since}` 기록 (원문 저장 금지)
- 프로젝트 문맥 보조: 작업 폴더의 `package.json`, `requirements.txt`, `Cargo.toml` 등으로 언어 추정(이름만, 내용 전송 없음)
- `hooks/stop`: `thinking: false`, 노출 시간 5초 이상이면 view 보고
- `statusline`: thinking이면 `[광고] 원티드 · 프론트엔드 채용 32건 → jamkkan open · 오늘 42P`, 아니면 `잠깐 · 오늘 42P`
- `jamkkan open`: 현재 광고 링크 열기 + click 보고
- `jamkkan balance`, `jamkkan prefs`
- 서버 꺼져 있으면 로컬 큐에 쌓았다가 재전송

## 디렉터리
```
shared/   taxonomy.json classify.js pickAd.js ads.sample.json (+ test)
extension/
cli/
server/
solana/
docs/
```
작업자 경계: 작업자 A = `extension/`, 작업자 B = `cli/` + `shared/`, 작업자 C = `server/` + `solana/`. 다른 작업자 폴더는 수정 금지. `shared/`가 아직 없으면 A·C는 명세의 함수 서명대로 임시 사본을 자기 폴더에 두지 말고 기다리거나 import 경로만 맞춰 둠.
