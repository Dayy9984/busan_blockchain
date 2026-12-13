# 잠깐 (Jamkkan) — AI 대기 시간 광고 네트워크

> AI(ChatGPT·Claude·Gemini 웹, Claude Code CLI)가 답을 생성하는 동안에만 **우리 화면**(크롬 확장 사이드 패널, Claude Code 공식 상태 표시줄)에 지금 하는 일과 맞는 광고를 띄우고, 광고비 60%를 사용자 포인트(1P = 1원)로 돌려주며, 정산 장부를 솔라나에 기록하는 네트워크입니다.

---

## 해커톤 트랙 및 심사 기준 대응

- **대회·트랙**: 부산 블록체인 해커톤 2026 · **2번 트랙 (Solana Venture)**
- **일정**: 예선 마감 2026-12-09 · 데모데이 2026-12-15 (BIFC TWO 22층)

| 심사 기준 | 잠깐의 설계 및 현재 구현 상태 | 비고 (확인·미구현 사항) |
| --- | --- | --- |
| **사업모델** | 광고비 예치 후 **사용자 60% · 광고 자리 제공자 20% · 운영 20%** 분배(CPM 1만 원·노출 1,000회 기준 사용자 6,000원, 제공자 2,000원, 운영 2,000원). 유료 AI 구독자에게도 닿는 신규 지면을 제공하며, 2027년 1월 부산 IT 기업 채용 3곳·부산시 청년 정책 2건 등 파일럿 광고주 5곳(각 100만 원, 노출 10만 회) 연결을 목표로 함 | 검증·서버비 0.8천 원은 팀 추정. 광고는 샘플(`shared/ads.sample.json`) 기준. 원화 예치·캠페인 예산 배정·정산 차감의 **에스크로 장부는 구현**(결제는 모의 PG 어댑터, 토스페이먼츠 교체 지점 `server/src/payments.mjs`). 포인트 교환은 모의 쿠폰 풀로 동작 |
| **시장성** | 국내 온라인 광고비는 2026년 추정 **11조 4,945억 원**(모바일 8조 9,662억 원; 2022년 8.71조 → 2023년 9.37조 → 2024년 10.10조 → 2025E 10.72조 → 2026E 11.49조 원, 한국방송광고진흥공사 「2025 방송통신광고비조사」). 국내 ChatGPT 모바일 앱 MAU **1,876만 명**(2026.10, 전년 대비 +43.8%, 아이지에이웍스 모바일인덱스), 한국은 ChatGPT Pro 구독자 수 세계 5위권(OpenAI 「ChatGPT 2026 리뷰」). 2026년 8월 ChatGPT 광고 한국 출시 | 첫 목표(국내 온라인 광고 0.1%, 연 115억 원)는 팀 가정치 |
| **글로벌 확장** | MVP(2026.12)에서 웹 3곳 + Claude Code CLI(4곳)로 시작해, 베타(2027.01~03)에서 Codex CLI, 확장 단계(2027.04~06)에서 Gemini CLI·VS Code 계열 편집기까지 총 **7곳**으로 연결 확대 계획. 해외(일본·동남아) 사용자는 같은 분배 비율로 **USDC** 지급 예정 | 국내 포인트 모델만 MVP 화면에 반영. 메인넷 정산·해외 USDC 지급·추가 도구 3곳 연동은 미구현(계획) |
| **결제와 소비자 앱** | 크롬 확장(Liquid Glass UI 사이드 패널)과 Claude Code 공식 `statusLine`으로 일반 소비자·개발자가 코인 없이 포인트(1P = 1원)로 적립 확인. 온체인 청구(`claim`)는 확장 포인트 탭에서 브라우저 지갑을 생성·가져오기 해 미서명 거래에 직접 서명하는 방식으로 동작 | 5,000P 교환은 서버에 구현 — 쿠폰 재원은 에스크로 사용자 풀(60%)에서 나가며, 실물 바코드 자리는 모의 코드(대행사 API 교체 지점 `server/src/gifticon.mjs`). 세금계산서는 국세청 필드 구조로 기록·발행 상태만 관리(전송은 미구현). 온체인 `claim`은 토큰 전송 없이 청구 기록(`ClaimRecord`)만 남기며, 현재 로컬 검증기에서만 검증됨 |

---

## 문제

AI에게 질문을 보내거나 에이전트에게 작업을 시킨 뒤, 사용자는 응답이 끝날 때까지 화면 앞에서 기다립니다. 발표 자료(`docs/deck/index.html`)에서 제시한 사용 유형별 하루 대기 시간 추정치는 다음과 같습니다.

| 사용 유형 | 가정 (횟수 × 1회 대기) | 하루 대기 시간 |
| --- | --- | --- |
| 가벼운 사용 | 8회 × 30초 | 4분 |
| 직장인 | 22회 × 30초 | 11분 |
| 대학생 | 34회 × 30초 | 17분 |
| 개발자 (웹) | 52회 × 30초 | 26분 |
| **개발자 (CLI 에이전트)** | **40회 × 72초** | **48분** |

> **확인 사항**: 위 횟수와 대기 시간은 모두 **팀 가정치(추정)**이며, MVP 단계에서 실측할 예정입니다. 현재 실측 데이터는 없습니다.

한편 기존 플랫폼 내 AI 광고(예: ChatGPT 광고)는 무료·Go 요금제 이용자에게만 답변 아래에 붙고, 유료 구독자에게는 닿지 않으며, 광고 수익을 사용자와 나누지 않습니다.

---

## 해결과 사용 흐름

잠깐은 남의 서비스 화면(DOM)이나 프로그램 파일을 패치하지 않고, **우리 화면**(크롬 확장 자체 사이드 패널, Claude Code 공식 `statusLine`)에만 AI가 답을 생성하는 동안 맥락 광고를 띄웁니다.

### 1. 크롬 확장 (ChatGPT · Claude · Gemini 웹)

1. **생각 중 감지**: 첫 실행 동의 이후 `chatgpt.com`, `claude.ai`, `gemini.google.com`에서 전송 버튼 클릭 또는 `Enter`(Shift 제외) 시점의 입력창 텍스트를 기기 안에서만 분류하고 원문은 즉시 버립니다. 사이트별 중지 버튼 선택자(선택자가 맞지 않으면 마지막 응답 글 길이가 2회 연속 늘어나는지 확인하는 휴리스틱)로 생성 중 상태를 감지합니다.
   - *확인 사항*: `docs/deck/index.html`에는 Gemini와 Claude 실제 화면에서의 감지 확인만 기재되어 있습니다. `chatgpt.com` 실제 화면 감지 여부는 문서상 별도 실측 기록이 없습니다.
2. **기기 내 맥락 광고 표시**: 서버 `GET /ads`(서버 미연결·데모 모드 시 `shared/ads.sample.json`)에서 전체 광고 목록을 받아, 기기 안 `pickAd()`가 20개 주제·최저 단가·차단 카테고리·시간당 최대 노출 수·최근 10분 중복 제외 조건으로 광고를 골라 사이드 패널에 띄웁니다. 패널의 "왜 이 광고?"에서 카테고리 이름과 기기 내 판단 안내를 볼 수 있습니다.
3. **5초 노출 인정 및 청구**: 사이드 패널이 보이는 상태에서 AI가 생성 중이고 광고가 **5초 이상** 유지되면 노출을 인정(`POST /impressions`)합니다. 서버가 정산(`POST /settle`)으로 머클 루트를 솔라나에 올리면, 사용자는 포인트 탭의 개인 지갑으로 미서명 `claim` 거래(`POST /claim-tx`)에 직접 서명해 온체인 청구 기록(`ClaimRecord`)을 남깁니다.

### 2. CLI (Claude Code)

1. `jamkkan install`이 `~/.claude/settings.json`에 `statusLine`(1초 갱신)과 `hooks.UserPromptSubmit`, `hooks.Stop`을 병합 등록합니다(쓰기 전 `settings.json.jamkkan.bak` 백업 생성, 기존 `statusLine`이 있으면 `--force` 없이는 덮어쓰지 않음).
2. `UserPromptSubmit` 훅이 stdin JSON의 `prompt`를 기기 안에서 분류해 `~/.jamkkan/state.json`에 `{thinking, category, since, ...}`만 기록합니다(원문 미저장, 대화 기록 파일 `transcript_path` 미열람). 작업 폴더의 `package.json`, `requirements.txt`, `Cargo.toml` 등은 파일 이름과 `package.json`의 분류용 의존성 이름만 메모리에서 참고하고 버립니다.
3. 응답 생성 중 상태 표시줄에 `[광고] <광고주> · <제목> → jamkkan open · 오늘 NP`(OSC 8 클릭 링크·ANSI 색상)를 출력하고, 대기 중에는 `잠깐 · 오늘 NP`를 출력합니다.
4. `Stop` 훅에서 생각 중 시간이 **5초 이상**이면 노출을 보고합니다. `jamkkan open`으로 광고 링크(`http`/`https`만 허용)를 열면 클릭이 보고됩니다. 서버가 꺼져 있으면 `~/.jamkkan/queue.jsonl`에 쌓았다가 재전송(`flush`)합니다.

---

## ChatGPT 광고와 차이

2026년 12월 기준 비교입니다(출처: OpenAI 「Testing ads in ChatGPT」(2026.08.11 갱신), OpenAI 도움말 「Ads in ChatGPT」, 잠깐 MVP 설계).

| 항목 | ChatGPT 광고 | 잠깐 (Jamkkan) |
| --- | --- | --- |
| 노출 대상 | 무료·Go 요금제, 성인 (Plus·Pro·Business 제외) | 유료 포함, 동의한 모든 이용자 |
| 노출 시점 | 답변이 끝난 뒤 아래쪽 | 답을 생성하는 동안 |
| 지원 도구 | ChatGPT 한 곳 | ChatGPT·Claude·Gemini 웹, Claude Code (MVP) |
| 광고 수익 | OpenAI가 가짐 (사용자 0%) | 사용자 60% · 광고 자리 제공자 20% · 운영 20% |
| 사용자 통제 | 유료 전환으로 끄기 | 최저 단가, 차단 주제, 시간당 빈도 직접 설정 |
| 맥락 판단 | OpenAI 서버에서 판단 | 사용자 기기 안에서만 판단 |
| 분배 기록 | 비공개 | 솔라나 공개 장부 |

---

## 개인정보 원칙

### 절대 원칙

1. **프롬프트 원문은 기기 밖으로 나가지 않으며 저장도 하지 않습니다(전송 0자).** 주제 분류 결과(`category`)도 서버로 보내지 않습니다.
2. **주제 분류와 광고 선택은 기기 안에서 끝냅니다.** 서버는 전체 광고 목록(`GET /ads`)을 통째로 내려주어 모든 사용자가 같은 목록을 받고, 기기 안에서 20개 고정 주제(`shared/taxonomy.json`) 키워드 점수로 분류(`shared/classify.js`)해 광고를 고릅니다(`shared/pickAd.js`, Brave 광고와 같은 방식). 분류 모델은 키워드 점수(MVP) → FastText(베타) → 온디바이스 MiniLM·DistilBERT ONNX(확장) 순으로 올라갑니다. 대규모 생성·확산 모델은 쓰지 않습니다.
3. **광고는 "생각 중일 때만" 잠깐 뜨는 우리 레이어에만 표시합니다.** 사이트의 문서 구조(DOM)는 건드리지 않고, 확장의 별도 섀도 루트 카드(화면 오른쪽 아래, "잠깐 광고" 표기)를 생각 중에만 붙였다가 답변이 끝나면 뗍니다. 사이드 패널과 Claude Code 공식 `statusLine`도 같은 규칙입니다. 웹스토어 정식 등록 전 각 서비스 약관 검토가 남아 있습니다.
4. **서버로 보내는 보고 필드는 최소화합니다.** 노출·클릭 보고(`POST /impressions`)에 포함되는 값은 `campaignId`, `surface`, `anonId`, `ts`, `nonce`, `kind`뿐입니다.

### 데이터 4겹 경계

| 경계 | 보관 위치 | 항목 |
| --- | --- | --- |
| **B4 · 기기 메모리** | 브라우저·CLI 메모리 | 프롬프트 원문, 주제 판단 결과 (사용 직후 폐기) |
| **B3 · 기기 저장소** | `localStorage` / `chrome.storage.local` / `~/.jamkkan/` | 포인트, 사용자 설정, 최근 본 광고, 테스트넷 전용 지갑 키 |
| **B2 · 검증 서버** | 서버 장부 JSON (`server/data/ledger.json`) | 익명 ID(`anonId`), 노출·클릭 횟수, 중복 방지 `nonce`, 정산 구간 기록 *(설계상 1인 인증 해시 포함 예정이나 현재 서버에는 1인 인증 미구현)* |
| **B1 · 솔라나 공개 장부** | 온체인 PDA 계정 | 캠페인 예치, 정산 머클 루트, 세 몫 합계, 분배 비율(`Params`), 거버넌스 투표, 청구 기록(`ClaimRecord`) |

### 체인·목록에 올리지 않는 것

- **블록체인 미기록**: 프롬프트, 주제·카테고리, 노출 원문, `anonId` 문자열 원문(`sha256(utf8(anonId))` 해시만 사용), `nonce`, `surface`, 개별 클릭 시각, 머클 증명 원본(루트만 기록), 서버 장부 JSON.
- **서버 API 보호**: `GET /epochs`는 머클 증명을 제외해 `anonId`가 목록에 노출되지 않습니다. 광고주에게는 K-익명 코호트 집계만 제공합니다 — `SPEC.md` 기준 대시보드(`GET /dashboard`)의 카테고리별 집계는 50건 미만이면 "기타"로 묶어 소집단 재식별을 막습니다.

---

## 포인트 규칙

- **단위**: `1P = 1원`. 국내 사용자에게는 코인을 지급하지 않습니다.
  - 서버 내부 정산과 온체인 머클 잎의 금액 단위는 **전(0.01원)**이며, 화면에서는 100으로 나누어 원(P)으로 표시합니다.
- **분배 비율**: **사용자 60% · 광고 자리 제공자 20% · 운영 20%** (온체인 기본값 `6000 / 2000 / 2000` bps).
  - 노출 1회 광고비 = `낙찰가(clearCpmKrw) / 1000` → 사용자 몫 60% (예: 입찰 12,000원·낙찰 11,000원 → 노출당 11원 → 사용자 **6.6P**).
  - **단가는 카테고리 실시간 입찰 경매로 결정**(`shared/auction.js`): 같은 카테고리 캠페인끼리 `bidCpmKrw`로 경쟁하고, 낙찰가는 경쟁 최고 입찰가(차상위가). 경쟁 없으면 최저가 5,000원. 전환 가치 높은 카테고리일수록 입찰 경쟁으로 단가 상승. 배분 비율 60·20·20은 어떤 낙찰가든 동일.
  - 클릭 1회 = `cpcKrw × 60%` (예: CPC 400원 → 사용자 **240P**). 확장에서 같은 노출에 대한 클릭 적립은 1회로 제한됩니다.
  - *구현 메모*: `SPEC.md`에는 CLI 상태 표시줄 노출이 낮은 단가로 적혀 있으나, 현재 구현(`cli/README.md`, `server/README.md`)은 노출 모두 `낙찰가 / 1000`의 60%, 클릭은 `cpcKrw`의 60%로 계산합니다.
- **노출 인정 조건**:
  - 웹: 사이드 패널이 보이는 상태에서 AI가 생성 중이고 광고가 **5초 이상** 유지될 때.
  - CLI: 생각 중 상태가 **5초 이상** 유지된 뒤 `Stop` 훅이 호출될 때.
- **상한 및 중복 방지**:
  - 1인 하루 적립 상한: **300P** (= 30,000전, 한국 날짜 기준).
  - 같은 `nonce`는 1회만 인정(중복 시 거부/409).
- **사용자 필터 및 기본 차단**:
  - 최저 단가(원/노출), 차단 카테고리, 시간당 최대 노출 수(확장 기본 30)를 기기에서 직접 설정할 수 있으며, 최근 10분 내 본 광고는 제외합니다.
  - 코인 리딩방(`crypto.signal`)·도박·대출 카테고리는 기본(항상) 차단됩니다.
- **교환**: **5,000P**부터 기프티콘·AI 구독료 지원으로 교환합니다. 서버 `POST /exchange`가 포인트를 차감하고 쿠폰을 발급하며, 쿠폰 원가는 에스크로 사용자 풀(광고비 60%)에서 나갑니다. 실물 바코드는 대행사 연동 지점의 모의 코드로 대체되어 있습니다.
- **원화 자금 흐름(국내 트랙)**: 광고주 카드·계좌 결제(모의 PG) → 에스크로 예치 → 캠페인 예산 배정 → 정산 구간마다 소진액이 사용자 60·파트너 20·운영 20 풀로 배분(`server/src/escrow.mjs`, 대시보드 '원화 에스크로' 표). 결제 시 세금계산서 레코드 자동 발행. 유저 충전금은 0원 — 포인트는 전부 무상 리워드라 선불업 등록 대상에서 빠지는 구조입니다.
- **에스크로 컨트랙트(해외 트랙 뼈대)**: 온체인 `distribute` 명령이 캠페인에 잠긴 예치금에서 파트너·운영 몫을 즉시 지급합니다. 사용자 몫은 에스크로에 남겨 청구 지급 재원으로 쓰는 구조이며, 실서비스는 같은 흐름을 SPL USDC 잔고로 돌립니다(MVP는 네이티브 SOL로 검증).
- **현재 구현 한계**: 서버의 60/20/20 비율과 하루 300P 상한은 `server`의 `points.mjs` 상수로 고정되어 있으며, 온체인 `Params` 계정을 읽어 반영하지 않습니다(`docs/TECH.md`).

---

## 솔라나 구조

- **프로그램 ID**: `SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA`
  - 소스: `solana/programs/jamkkan/src/lib.rs`, 클라이언트: `solana/lib/program.mjs` (`@solana/web3.js`로 직접 인코딩)
- **허용 클러스터**: 로컬 검증기(`localnet`, 기본 RPC `http://127.0.0.1:18899`)와 `devnet`만 허용합니다. 메인넷 주소는 거부합니다.
- **바이트 순서**: 계정 필드·명령 인자·PDA 시드 정수는 리틀 엔디언(little-endian). 머클 잎 내부의 `epoch`와 `points`만 빅 엔디언(big-endian)입니다.

### 1. 지갑 종류 (역할별 키 분리)

로컬 키 파일은 `solana/.keys/`에 저장되며 저장소에는 포함하지 않습니다(`localnet-up.mjs`가 없으면 생성).

| 키 종류 | 위치 | 서명하는 명령 | 부담 (수수료·임대료) |
| --- | --- | --- | --- |
| **배포·권한 키** (`authority`) | `solana/.keys/localnet-authority.json` | `initialize`, `init_founder` (`execute` 시연 crank 서명 포함) | `initialize`, 창립 멤버 계정 |
| **정산 키** (`settler`) | `solana/.keys/settler.json` | `post_epoch` 전용 (서버 `POST /settle`이 사용) | `EpochRecord` 계정 |
| **광고주 키** (`advertiser`) | `solana/.keys/advertiser.json` | `create_campaign` | `Campaign` 임대료 + 예치 람포트 |
| **창립 멤버** (3그룹) | `solana/.keys/founder-{user,provider,ops}.json` | `propose`, `vote`, `sponsor_member`(스폰서). `init_founder` 당시에는 서명하지 않음 | 제안·투표 계정, 새 멤버 임대료 |
| **추가 멤버** (3그룹) | `solana/.keys/member-{user,provider,ops}.json` | `sponsor_member`(함께 서명), `vote` | 자기 투표 계정 |
| **사용자 지갑** (`claimer`) | 파일 없음. 브라우저 `localStorage` / 확장 `chrome.storage.local` (테스트넷 전용) | `claim` | 없음 — 수수료·`ClaimRecord` 임대료는 정산 키가 대납 |

- 한 공개키는 `Member` PDA가 하나뿐이므로 한 그룹에만 속할 수 있습니다. 정산·광고주·권한·사용자 지갑은 멤버가 아닙니다.
- 서버는 사용자 비밀키를 받지 않습니다. `POST /claim-tx`는 `feePayer = 정산 키`인 미서명 거래만 내려주고 사용자 지갑이 직접 서명합니다. 서명된 거래는 `POST /claim-submit`으로 돌아와 서버가 정산 키로 공동 서명해 제출합니다. 제출 전 서버는 `feePayer`가 정산 키인지, 명령이 `claim` 하나인지 검증해 사용자가 대납 키로 다른 지출을 하지 못하게 막습니다. 사용자는 SOL 없이 서명만 합니다.
- `Params.authority`와 `Params.settler`는 `initialize` 시 한 번 저장되며 거버넌스로 바꿀 수 없습니다.

### 2. 온체인 계정 (PDA)

모든 계정은 8바이트 판별자 `sha256("account:<이름>")[0..8]` 뒤에 본문이 옵니다.

| 계정 | PDA 시드 | 주요 필드 | 본문 / 공간 크기 |
| --- | --- | --- | --- |
| `Params` | `["params"]` | `authority`, `settler`, `user_bps`, `provider_bps`, `ops_bps`, `daily_cap`, `bump` (초기값 6000/2000/2000, `daily_cap` 300) | 75B / 83B |
| `Registry` | `["registry"]` | `counts [u16; 3]`, `founders [Pubkey; 3]`, `bump` | 103B |
| `Member` | `["member", authority]` | `group u8`, `authority`, `bump` | 34B |
| `Campaign` | `["campaign", advertiser, id(u64 LE)]` | `advertiser`, `id`, `budget`, `cpm`, `bond`, `bump` (계정 잔액에 예치 람포트 포함) | 65B |
| `EpochRecord` | `["epoch", epoch(u64 LE)]` | `epoch`, `merkle_root [u8; 32]`, `user_total`, `provider_total`, `ops_total`, `poster`, `bump` | 97B |
| `ClaimRecord` | `["claim", epoch(u64 LE), anon_hash(32)]` | `epoch`, `anon_hash`, `amount`, `claimer`, `bump` | 81B / 89B |
| `Proposal` | `["proposal", id(u64 LE)]` | `id`, `proposer`, bps 3개, `daily_cap`, `yes [u16; 3]`, `no [u16; 3]`, `executed`, `bump` | 64B / 72B |
| `VoteRecord` | `["vote", proposal, voter]` | `proposal`, `voter`, `approve`, `bump` | 66B |

### 3. 프로그램 명령 (9개)

명령 판별자는 `sha256("global:<이름>")[0..8]`입니다.

| 명령 | 서명자 | 핵심 조건 및 동작 |
| --- | --- | --- |
| `initialize(settler)` | `payer` | `Params`·`Registry` 생성. `authority = payer`, `settler = 인자`. 초기값 6000/2000/2000, `daily_cap` 300 |
| `init_founder(group, founder)` | `authority` | `group < 3`, 해당 그룹 `counts == 0`, 타 그룹 창립자와 공개키 중복 불가. 창립자 서명 불필요 |
| `sponsor_member(group)` | `sponsor`, `member_authority` | 스폰서와 같은 그룹(`group < 3`)에 새 `Member` PDA 생성, `Registry` 해당 그룹 인원 +1 |
| `create_campaign(id, budget, cpm, bond)` | `advertiser` | `budget + bond > 0`. 임대료 + 예치 람포트를 프로그램 소유 계정에 예치 *(현재 인출 명령 없음)* |
| `post_epoch(epoch, merkle_root, user_total, provider_total, ops_total)` | `settler` | `Params.settler`만 호출. 동일 `epoch` PDA 중복 시 거절(`already in use`). 합계와 잎/bps 일치 검사 및 토큰 이동 없음 |
| `claim(epoch, anon_hash, amount, proof)` | `claimer` + `payer` | `proof` 길이 ≤ 16. 잎 해시와 머클 루트 일치 검증 후 `ClaimRecord` 생성(청구자 공개키 기록). `claimer`는 서명만 하고 수수료·`ClaimRecord` 임대료는 별도 서명자 `payer`(정산 키)가 부담. 동일 `(epoch, anon_hash)` 재청구는 다른 지갑 포함 `already in use`로 거절. 토큰 전송 없음 |
| `propose(id, user_bps, provider_bps, ops_bps, daily_cap)` | `proposer` (멤버) | 그룹 무관. 세 bps 합 == 10000, `daily_cap > 0`, 동일 `id` 중복 불가 |
| `vote(approve)` | `voter` (멤버) | 실행 전 제안에 대해 멤버당 1표(`VoteRecord` PDA로 중복 방지). 표 변경 명령 없음 |
| `execute()` | `crank` (누구나) | 실행 전 제안에 대해 세 그룹 모두 `counts > 0` 및 `yes * 2 > counts`일 때만 `Params` 갱신 및 `executed = true` |

### 4. 거래 흐름과 머클 규칙

| 단계 | 경로 | 내용 | 서명 |
| --- | --- | --- | --- |
| **T1** | 광고주 지갑 → 프로그램 | `create_campaign`: 광고비와 보증금을 캠페인 계정에 예치 | 광고주 |
| **T2** | 확장·CLI → 서버 | `POST /impressions`: `campaignId`, `surface`, `anonId`, `ts`, `nonce`, `kind` 보고. 서버에서 60/20/20 전 계산·하루 300P 상한·nonce 중복 검사 | 없음 |
| **T3** | 서버 → 프로그램 | `POST /settle`: 미정산 노출을 묶어 머클 루트 계산 후 정산 키로 `post_epoch` 전송(`localnet` 기본 경로에서는 메모 거래 미전송; `JAMKKAN_CLUSTER=devnet`일 때만 `post_epoch` 대신 메모 거래 `jamkkan:v1:epoch=...` 전송) | 정산 키 |
| **T4** | 서버 → 사용자 지갑 | `GET /proof/:anonId`(가장 큰 확정 epoch만 조회) 및 `POST /claim-tx`(`{anonId, wallet}`)로 `feePayer = 정산 키`인 미서명 `claim` 거래(base64) 반환 | 없음 |
| **T5** | 사용자 지갑 → 서버 → 프로그램 | 사용자가 `claim` 거래에만 서명해 `POST /claim-submit`으로 보내면 서버가 `feePayer`·단일 명령 검증 후 정산 키로 공동 서명해 제출. 수수료·임대료는 정산 키 부담. 증명 검증 후 `ClaimRecord` 기록, 재청구 거부 | 사용자 + 정산 키 |
| **T6** | 그룹 멤버 지갑 → 프로그램 | `propose` · `vote` · `execute`: 분배 비율과 하루 상한 변경 | 멤버 (실행은 누구나) |

**머클 트리 규칙**:
- `anon_hash = sha256(utf8(anonId))`
- 잎 = `sha256(anon_hash || epoch u64 빅엔디언 8B || points u64 빅엔디언 8B)` (`points`는 해당 구간 사용자 몫의 전)
- 잎은 해시 바이트 순 정렬, 부모 = `sha256(작은 자식 || 큰 자식)`
- 홀수 개이면 마지막 노드를 자기 자신과 짝짓지 않고 그대로 승격(형제가 없는 층은 증명 생략)
- 빈 구간 루트 = `sha256(빈 바이트)`, 온체인 증명은 형제 해시 최대 16개

### 5. 거버넌스 규칙 및 한계

- **3개 그룹 · 1인 1표**: 그룹 `0`(사용자), `1`(광고 자리 제공자), `2`(운영). 거버넌스 토큰이 없어 투표권을 사고팔 수 없습니다.
- **가입**: `initialize` 직후 권한 키가 그룹별 `init_founder` 1회 실행 → 이후 같은 그룹 기존 멤버가 `sponsor_member`로 새 멤버를 추천(새 멤버도 함께 서명).
- **통과 조건**: 세 그룹 모두 `counts > 0`이고 **엄격 과반 `yes * 2 > counts`** (`saturating_mul`, u32)를 만족해야 합니다.
  - 예: 그룹 인원이 2명일 때 찬성 1표는 `1 * 2 > 2`가 거짓이므로 실패하며, 2표 모두 찬성해야 통과합니다.
  - 반대표는 별도 거부권이 아니지만, 어느 한 그룹이라도 찬성이 과반을 넘지 못하면 `execute` 전체가 `each group needs a strict majority`로 실패하고 `Params`는 유지됩니다.
- **제약 및 미구현 한계 (`docs/TECH.md`)**:
  - 투표 기간·타임락·정족수 상한·투표 변경 명령은 없습니다.
  - 바꿀 수 있는 값은 `user_bps`, `provider_bps`, `ops_bps`(합 10000), `daily_cap`(1 이상)뿐이며 `authority`·`settler`는 변경 불가합니다.
  - 서버의 60/20/20 적립식과 300P 상한은 온체인 `Params`를 읽지 않습니다.
  - `post_epoch`는 정산 키가 임의 루트·합계를 기록할 수 있고 `claim`은 청구 합과 `user_total`을 대조하지 않습니다.
  - 캠페인 예치 람포트 인출 및 사기 광고 신고·보증금 차감은 다음 단계 과제입니다.

---

## 테스트넷에서 검증한 것

> **devnet(2026-12-11)**: 프로그램을 공개 devnet에 실제 배포하고 정산 기록·수수료 대납 청구·거버넌스 제안/투표/실행까지 모두 실제 거래로 확인했습니다. 전체 서명과 탐색기 링크는 `solana/DEVNET_RESULT.md`에 있습니다.
>
> **로컬 검증기**: 아래 기록은 **로컬 솔라나 검증기(`http://127.0.0.1:18899`)**에서 실행해 `solana/E2E_RESULT.md`와 `solana/LOCALNET_FLOW.md`에 남긴 결과입니다. 로컬 탐색기 링크(`?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899`)는 해당 원장을 띄운 로컬 브라우저에서만 조회됩니다.

### 1. 전체 E2E 검증 (`solana/E2E_RESULT.md`)

- **상태**: 통과 · **시각**: `2026-12-07T05:34:54.839Z` · **RPC**: `http://127.0.0.1:18899` (확인 후 검증기 종료)
- **프로그램**: `SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA`
- **계정 대조 결과**:
  - 캠페인 예치: 예산 `1000000` + 보증금 `500000` 람포트 → 계정 잔액 `2898960` 람포트
  - 구간 1 머클 루트: `40dde0d2c9b4247de889e29a2c5baec6a46f46373157095305eba115ce8cb586`
  - 세 몫 합계: 사용자 `1200` / 제공자 `400` / 운영 `400`
  - 잘못된 머클 증명: 거부됨 (`merkle proof rejected`)
  - 한 그룹 반대 시 실행: 거부됨 (`Params` 6000/2000/2000, 하루 상한 300 유지)
  - 세 그룹 과반 찬성 시 실행: `Params` 5000/3000/2000, 하루 상한 280으로 변경 확인
  - 메모 재조회 루트: `40dde0d2c9b4247de889e29a2c5baec6a46f46373157095305eba115ce8cb586` (서버 계산값과 일치), `verify.mjs` 검증 일치

<details>
<summary>E2E 검증 거래 서명 17건 펼치기</summary>

| 단계 | 서명 |
| --- | --- |
| `initialize` | `5RTq9gE9xQZTZCyySw4XftgmJMYSqWZx7sCPQYD5gWrHCZLXoZzCmgCCAKRu1gpmpnqYVL7USDizQ7SpfNwecNFa` |
| `init_founder_0` | `3fte3MF2D1WQkkUp49d5SgYAsSTiRRfn5QvydC7xf67mdsWfui4F1cUz4cG5YFbpH3dkTCKPaNXhn88PbwZszL97` |
| `init_founder_1` | `64kiXX9SZHT8Vj5E1pPxpyikv7fz78UBsrEXLUMMwZxKkFtsQf3Lr8oBeojTb8Dkp64x6WfERXxMGPMczmR2vYXC` |
| `init_founder_2` | `4rykuNvnfHenXjRSBfMcWHBQ2GmSiZizGR6fPtn2HgNs1Yd9wmk4AsVnakkR8Rsyde77bRfSt16Z5yM88XtdquvQ` |
| `create_campaign` | `BZqtB1QTTMR3UtzLof7LFe74mjQWpkJ5BsePUJaoVuY8iDRieKETkm8skz642TNqRTvgKPCcgUyqmRanom2KKKK` |
| `post_epoch` | `XfRdDjLKGANpKKwBS4vZEE1dKUVLL5H7UEkWvYyrQhqBXyExWbwq7T55KvMK2Mz1n36X57HxTuHqMmNjdG275mY` |
| `claim` | `5EiijB8srhNDr49Eu4gwffh2G544Nyc2jskUrT411ARrA61Bj8zP2L9c23fdg5pBKyEVEwpoaQHCCT9cpEbiS1Rd` |
| `propose_oppose` | `4hCdRDHvJ9XwEhMzSfA9S3K5CNrs5v4ZWMkBW5ypGb6NuxNefrXuBKiUYHk7KYqK7u6NhxQWAxrMtCkddeH7PtN9` |
| `vote_user_no` | `9Hed8sUjhYa63vANENGpmryPGFxwG6tXnRA4k1er3KMjBV2JdX9JnfsyjhCVR6fD2SJqe5AffxnNZnx554aH2Zn` |
| `vote_provider_yes` | `265CvkwXMtzEdGGSBeT7H8w5Q5WRPjdNkDz8rAiAqZ8yJAjBdWeLQ65Qi9jVFzbHyU5z6j3xsTnGXZmjcpR91rVL` |
| `vote_ops_yes` | `wnJEBqK2Z3UQp8TSTbrfGHMSE59tj4LFJCgcnjqwi6YEQZAxt8xAkKotcGmB2tzc8VTzf5RytFFqXdkUmemRLdL` |
| `propose_pass` | `4qDL8X7FU5hXbC2AQyahAKSbLAK6KJa6Q8d6oFN6bt8fiUfKtnbgYAomDAucqxGhCDdKS8ZtYAGWTYJ1ZmE4ipjq` |
| `vote_pass_0` | `DC8jnceP9yv8zpnGS8zr9MrojmreeSkanmbztk7K5sGyao9o8sNvP8KUjVez6YrejENdt2LgqTHof79oF8ur2K9` |
| `vote_pass_1` | `4uwn4gqSiwjGGzd6zZUeGf6zhGFjebQR31fDe4bkpHh9EF4XhxJFwE6MktggM9vZbTxAvwgXWafrBzpgv67GrzuZ` |
| `vote_pass_2` | `4EAPiLenaDXNSp65eWACenSxRzNAweekwVYUuTtDbH4nRs554iz3GYN9wnmKrKSUBbsNjHv6zpbLgB5MSCkfrVkp` |
| `execute_pass` | `2nDG2J3YamVsUh2YWeXgCNpBHzSifRyYyffPAYzXNwbCV7tAvhkByc352SnQk1LhtLF5hH3gKaJobMKAkk1CoHHB` |
| `memo` | `3KAjdjJn9Uhekk3faEcZN1Ax3t8vfQLRftFDhnhMwt1gdGZBAQzXk1evES5iu1RFYQKhM2nuZE24xT8y8MLXEHGU` |

</details>

### 2. 로컬 테스트넷 청구 흐름 검증 (`solana/LOCALNET_FLOW.md`)

- **상태**: 통과 · **시각**: `2026-12-07T06:12:39.104Z` · **RPC**: `http://127.0.0.1:18899`
- **프로그램**: `SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA`
- **검증 내용**:
  - 구간 `1`, 머클 루트 `2b4c805b06571ae5ad69561472f40c98e94a7f7415126a5454313ea8c98bbc49`
  - 사용자 몫 `900`전, 익명 해시 `049ee08bd40a6cd85dc1a0a537fc45fbff83b9bf5bd6efbfb4853bef41e70555`
  - 사용자 지갑 `EyjzHZ9MTwBth5A5q3v3uvMwHK5HmA36AtaRrJrw1D3X` → 온체인 `ClaimRecord` 청구자·금액(`900`) 일치 확인
  - 온체인 `Params` 읽기 확인: 분배 `6000 / 2000 / 2000` bps, 하루 상한 `300`, 정산 키 `J8JZTk1jfXhiPD5Eydd5w7EEG9Pef9XwuvBCQZwuVWoY`
  - 같은 구간·해시 재청구: 거부됨 (`already in use`, PDA `BXTCRHheEHUjp9D3vH6eKnZ7BLuAcACCdcTGZkuF4Jun`, `custom program error: 0x0`)
- **서명**:
  - `post_epoch`: `4BCC1XPhGb5wdL1yR3otGzYfNTQsrSGYJRztLLMSMTDUonJFAUohjNP6TfDLLijmVResnndP9p8zeCyBkUiUqmDJ`
  - `claim`: `egXZ5YS9ZTS7EQe2E2GYM2Jw9agtok1Dn4upYk325epXeNRo3X9eFWADxXXMb3CcqDY8FeVLDNQ3ZanE1SgjujT`

---

## 폴더 구조

```text
solana_hakbin/
├── SPEC.md          # MVP 전체 명세
├── shared/          # 공용 주제 분류표(20개, taxonomy.json), 분류기(classify.js), 광고 선택(pickAd.js), 샘플 광고(ads.sample.json, 17건)
├── extension/       # 크롬 확장(Manifest V3, 순수 JS). lib/는 shared/ 복사본, ui/는 ui/dist/ 복사본
├── ui/              # 사이드 패널·설정·동의 화면 소스(React 19, Vite, Tailwind CSS v4, Liquid Glass UI, 테스트넷 지갑·청구 서명)
├── cli/             # jamkkan CLI(Node 22, 외부 의존성 없음): Claude Code statusLine 및 훅
├── server/          # 노출 검증·포인트·머클 정산·미서명 청구 거래·대시보드 서버(Node 22 node:http, 포트 47800)
├── solana/          # 솔라나 프로그램 jamkkan(Rust), @solana/web3.js 클라이언트, 로컬넷·거버넌스·devnet 스크립트, 검증 결과 문서
└── docs/            # 기술 메모(TECH.md), 발표 덱(deck/index.html), 시연·발표 대본, 프로젝트 소개서
```

---

## 설치 및 실행

### 사전 요구사항

- **Node.js 22 이상** (`shared`, `extension`, `cli`, `server`, `solana`)
- **Chrome 116 이상** (크롬 확장 사이드 패널)
- **pnpm** (`ui/` 개발·빌드·검증 시)
- **Rust(rustup 툴체인 `1.95.0-sbpf-solana-v1.57`) + Solana CLI 4.4.2** (`cargo-build-sbf`, `solana-test-validator` — 로컬 검증기·프로그램 빌드 시; `anchor` CLI는 사용하지 않음)

### 1. 솔라나 프로그램 빌드 및 로컬 검증기 실행 (포트 `18899`)

```bash
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
cd solana
npm install
cargo-build-sbf --manifest-path programs/jamkkan/Cargo.toml
node scripts/localnet-up.mjs
```

- 검증기 포트: RPC `http://127.0.0.1:18899`, faucet `19900`, gossip `18998` (`8899` 포트는 사용하지 않음), 원장 `/tmp/jamkkan-ledger`, 로그 `/tmp/jamkkan-validator.log`.
- `localnet-up.mjs`가 검증기 기동, 프로그램 배포, `initialize`, `init_founder` 3회, 데모 캠페인 생성, 정산·창립 키 에어드롭을 수행하고 주소를 `solana/.localnet.json`에 저장합니다.
- 전체 흐름 시연: `node scripts/localnet-flow.mjs` (노출 3건 → `post_epoch` → 증명 → `claim` → 재청구 거부 → `LOCALNET_FLOW.md` 기록)
- 거버넌스 시연: `node scripts/gov-demo.mjs` (한 그룹 반대 시 실패 → 세 그룹 과반 시 5500/2500/2000 변경)
- 검증기 종료: `node scripts/localnet-down.mjs`

### 2. 정산·대시보드 서버 실행 (포트 `47800`)

`server/`에는 별도 `npm install` 대상이 없으며 `solana/node_modules`의 `@solana/web3.js`를 읽습니다. 위 1단계의 `cd solana && npm install` 이후 실행합니다.

```bash
cd server
JAMKKAN_CLUSTER=localnet node src/index.mjs
```

- 서버: `http://127.0.0.1:47800`
- 대시보드: `http://127.0.0.1:47800/dashboard`
- 환경 변수: `PORT`(기본 `47800`), `HOST`, `JAMKKAN_DATA`(기본 `server/data/ledger.json`), `JAMKKAN_CLUSTER`(기본 `localnet`, devnet 메모 거래만 보내려면 `devnet`), `JAMKKAN_RPC`(기본 `http://127.0.0.1:18899`)

### 3. 크롬 확장 준비 및 로드 (UI 빌드 포함)

```bash
# shared/ 복사 및 아이콘 생성
cd extension
bash scripts/sync-shared.sh
node scripts/gen-icons.mjs
```

UI 소스를 수정·빌드해 확장에 반영하거나 단독 미리보기할 때:

```bash
cd ui
pnpm install
pnpm dev      # 미리보기: http://127.0.0.1:5173/sidepanel.html (options.html, onboarding.html)
pnpm build    # ui/dist/ 생성
bash scripts/install-into-extension.sh   # ui/dist/ -> extension/ui/ 복사
```

Chrome에 올리기:
1. `chrome://extensions` 열기 → **개발자 모드** 켜기
2. **압축해제된 확장 프로그램을 로드** 클릭 → `extension/` 폴더 선택
3. 툴바의 **잠깐** 아이콘 클릭으로 사이드 패널 열기 (서버·AI 사이트가 없어도 설정의 **데모 모드**와 **생성 중 시뮬레이션**으로 동작 확인 가능)

### 4. CLI 실행 및 Claude Code 등록

```bash
cd cli
node bin/jamkkan.js demo        # 가짜 프롬프트로 3초 상태 표시줄 시연
node bin/jamkkan.js install     # ~/.claude/settings.json에 statusLine·훅 등록(백업 생성)
node bin/jamkkan.js uninstall   # 등록 해제
```

추가 명령: `balance`, `open`, `flush`, `prefs` (`cd cli && npm link` 후 `jamkkan` 명령으로 사용 가능).

---

## 테스트

> **확인 사항**: 아래 명령은 각 폴더의 `README.md`와 `package.json`에 정의된 테스트 항목입니다. 이 문서를 작성하는 시점에는 별도로 테스트를 재실행하지 않았습니다.

```bash
# 1. 공용 분류·광고 선택
node shared/test.mjs

# 2. 크롬 확장 (shared 복사, 아이콘 생성, 문법·단위 테스트 / 실제 크롬 클릭 제외)
cd extension && node scripts/verify.mjs

# 3. UI (단위 테스트 / 빌드 후 헤드리스 크롬 스크린샷·스크립트 검사)
cd ui && pnpm test
cd ui && pnpm build && pnpm verify

# 4. CLI (임시 HOME 사용, 실제 ~/.claude 미변경)
cd cli && node --test

# 5. 서버 (solana/node_modules 필요, 검증기 미접속)
cd server && npm test

# 6. 솔라나 단위 테스트 및 메모 검증
cd solana && npm test
cd solana && node verify.mjs <메모_서명>
```

> **주의**: `solana/scripts/localnet-e2e.mjs`는 기본 RPC가 `8899`이며 같은 원장 경로(`/tmp/jamkkan-ledger`)를 사용하므로, `18899` 검증기가 떠 있는 동안 동시에 실행하면 원장이 충돌합니다.

---

## 로드맵

발표 자료(`docs/deck/index.html`) 기준 팀 계획입니다(일정은 예정 사항이며 미확정).

| 단계 | 기간 | 누적 연결 도구 | 주요 계획 |
| --- | --- | --- | --- |
| **P1 · MVP** | 2026.12 | 4곳 | 크롬 확장(ChatGPT·Claude·Gemini 웹) + Claude Code 상태 표시줄, 테스트넷 정산. 2026.12.09 예선 제출, 2026.12.15 데모데이 실시간 시연 |
| **P2 · 베타** | 2027.01 ~ 03 | 5곳 (+1) | 2027.01.04 베타 공개 목표(크롬 웹스토어 등록, CLI 배포, 포인트 교환 시작), Codex CLI 연결, 부산 파일럿 광고주 5곳(IT 채용 3 + 부산시 청년 정책 2, 클릭률·지원 전환·7일 유지율 측정) |
| **P3 · 확장** | 2027.04 ~ 06 | 7곳 (+2) | Gemini CLI 및 VS Code 계열 편집기 연결, 메인넷 정산, 일본·동남아 사용자에게 USDC 지급 |

후속 기술 과제(`docs/TECH.md`, `docs/deck/index.html`): 온체인 `Params`와 서버 적립식 연동, 캠페인 예치금 인출 및 사기 광고 신고·보증금 차감, 1인 인증 및 실제 포인트 교환 구현.

---

## 제출물 링크

| 항목 | 링크 / 위치 | 상태 |
| --- | --- | --- |
| 공개 저장소 | `https://github.com/OpenScoutAI/busan_blockchain` | `docs/deck/index.html` 기재 주소 (공개·최신 반영 여부 별도 확인 필요) |
| 프로젝트 소개서 / 발표 덱 | `[제출 링크 입력 예정]` | 저장소 내 `docs/잠깐_프로젝트소개서.pdf`, `docs/deck/deck.pdf` |
| 3분 데모 영상 | `[제출 링크 입력 예정]` | 저장소 내 `docs/video/demo.mp4` |
| 피칭 영상 | `[제출 링크 입력 예정]` | 저장소 내 `docs/video/pitch.mp4` |
| 솔라나 탐색기 (devnet) | [프로그램](https://explorer.solana.com/address/SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA?cluster=devnet) · [대납 청구 거래](https://explorer.solana.com/tx/4MdMijcF3smDvfur5kGfDB2AnnHKzFtA4pWjJ9LQJPEBNyNTzxMm7Pk1jUxaY6gaDfzogMWAyWMTZTwnKCiWGC5E?cluster=devnet) · [거버넌스 실행](https://explorer.solana.com/tx/4v6p7wUJptR4ZWdpaBTsodWEyHPmNwHnu63qXRJirpjHzdtuxhGdexmNGfLSpNPLacNJbyzPfZADyqCCwPvyCrw9?cluster=devnet) | devnet 실배포·실행 확인 (`solana/DEVNET_RESULT.md`) |

---

## 라이선스

- **본 저장소**: **MIT** (루트 `README.md` 표기 기준. *참고: 현재 저장소 루트에 별도 `LICENSE` 파일은 포함되어 있지 않습니다.*)
- **제3자 고지 (`ui/THIRD_PARTY.md`)**:
  - **liquid-glass** (`https://github.com/bilalgursen/liquid-glass`): **MIT License**, `Copyright (c) 2026 Bilal Abdullah Gürşen`. `ui/src/components/liquid-glass/`에 원본 파일을 수정 없이 그대로 포함했습니다.
  - `@ui-sdk/core`, `@ui-sdk/react` (`0.1.0-beta.13`): `liquid-glass` 의존성으로 설치하며 소스는 복사하지 않았습니다.
