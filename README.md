# 잠깐 (Jamkkan) — AI 대기 시간 광고 네트워크

부산 블록체인 해커톤 2026 · 2번 트랙(Solana Venture) 제출작.

AI(ChatGPT·Claude·Gemini 웹, Claude Code)가 답을 생성하는 동안에만 **우리 화면**(크롬 확장 사이드 패널, Claude Code 상태 표시줄)에 지금 하는 일과 맞는 광고를 띄우고, 광고비 60%를 사용자 포인트(1P = 1원)로 돌려줍니다. 광고비 예치·정산 루트·분배 비율은 솔라나에 기록합니다.

- **프롬프트는 기기 밖으로 나가지 않습니다.** 주제 분류(20개)와 광고 선택은 기기 안에서 하고, 서버로는 캠페인 ID·익명 ID·시각·중복 방지값만 갑니다.
- 남의 화면에 광고를 끼워 넣지 않습니다. 크롬은 확장 자체 사이드 패널, CLI는 Claude Code 공식 `statusLine`만 씁니다.
- 분배 비율(사용자 60 · 광고 자리 제공자 20 · 운영 20)은 세 그룹이 모두 과반 찬성해야 바뀝니다.

## 구성
| 폴더 | 내용 |
|---|---|
| `shared/` | 주제 분류표, 분류기, 광고 선택, 샘플 광고 |
| `extension/` | 크롬 확장(MV3). `ui/`는 Liquid Glass 기반 화면 빌드 결과 |
| `ui/` | 사이드 패널·설정·동의 화면 소스(React 19, Vite, Liquid Glass UI) |
| `cli/` | `jamkkan` CLI: Claude Code 상태 표시줄·훅 |
| `server/` | 노출 검증·포인트·정산 서버, 대시보드 (포트 47800) |
| `solana/` | Anchor 프로그램 `jamkkan`, devnet 메모 정산 `settle.mjs` |
| `docs/` | 명세, 발표 자료, 대본 |

## 빠른 실행
```bash
# 서버
cd solana && npm install && cd ../server && node src/index.mjs   # http://127.0.0.1:47800/dashboard

# 크롬 확장: chrome://extensions → 개발자 모드 → '압축해제된 확장 프로그램 로드' → extension/
# 사이드 패널 설정 탭에서 데모 모드로 AI 사이트 없이도 시연 가능

# CLI (Claude Code)
cd cli && node bin/jamkkan.js demo        # 터미널 시연
node bin/jamkkan.js install                # ~/.claude/settings.json 에 statusLine·훅 등록(백업 생성)
```

## 테스트
```bash
node shared/test.mjs
(cd extension && node scripts/verify.mjs)
(cd cli && node --test)
(cd server && npm test)
(cd ui && pnpm test)
```

## 라이선스
MIT. `ui/`의 Liquid Glass 컴포넌트는 bilalgursen/liquid-glass(MIT)에서 그대로 가져왔습니다(`ui/THIRD_PARTY.md`).
