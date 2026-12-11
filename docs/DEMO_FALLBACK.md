# 데모데이 시연 폴백 절차 (2026-12-15)

행사장 네트워크가 불안정할 때를 대비한 우선순위 절차.

## 기본 구성: devnet (실배포 완료)

- 프로그램 `SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA` 가 devnet에 배포되어 있다 (`solana/DEVNET_RESULT.md`).
- 서버를 devnet 모드로 띄우기: `JAMKKAN_CLUSTER=devnet node server/src/index.mjs`
- 정산 키 `J8JZTk1jfXhiPD5Eydd5w7EEG9Pef9XwuvBCQZwuVWoY` 에 잔여 SOL 있음. 부족하면 faucet.solana.com에서 GitHub 로그인 후 추가 수령.
- 대시보드 헤더 배지가 `devnet`으로 표시되는지 확인.

## 시연 순서 (정상)

1. Gemini·Claude 웹에서 질문 → 생각 중 오버레이 광고 카드 → 5초 뒤 적립
2. 포인트 탭 → 개인 지갑 → 청구 서명(사용자는 SOL 불필요, 수수료 운영 대납)
3. Solana Explorer에서 청구 거래 확인
4. 서버 대시보드 `/dashboard` (클러스터 배지 확인)
5. 거버넌스 투표 터미널 로그

## 네트워크 상태별 플랜

| 상황 | 대응 |
|---|---|
| devnet RPC 지연·429 | 서버를 `JAMKKAN_CLUSTER` 없이(localnet 기본) 재기동 + 검증기 18899 기동 후 로컬 시연으로 전환. 탐색기는 `?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899`. 체인 증명은 이미 완료된 devnet 거래 링크(`solana/DEVNET_RESULT.md`)를 화면에 보여줌 |
| 행사장 인터넷 전면 다운 | 전부 로컬로 동작: 서버(47800) + 검증기(18899) + 확장 데모 모드는 오프라인 가능. devnet 링크는 접속 불가이므로 미리 열어둔 탐색기 탭 또는 DEVNET_RESULT.md 화면 공유 |
| 장비 고장 | `docs/video/demo.mp4` 최종 녹화 영상 재생 (이번 버전은 실사용 녹화) |

## 시작 전 체크리스트

- [ ] 서버: `JAMKKAN_CLUSTER=devnet node server/src/index.mjs` → `curl localhost:47800/chain` 에서 `"cluster":"devnet"` 확인
- [ ] 폴백용 로컬 검증기 준비: `solana-test-validator --rpc-port 18899 --faucet-port 19900` (필요 시에만)
- [ ] 확장 설치 + 동의 완료 상태
- [ ] 포인트 탭 지갑 생성됨 (청구 시연용, SOL 필요 없음 — 정산 키 대납)
- [ ] Gemini·Claude 로그인 유지 확인
- [ ] 발표 자료 `docs/deck/index.html` (프레젠테이션 모드는 파일 직접 열기)
- [ ] devnet 탐색기 탭 미리 열어두기 (프로그램 주소 페이지)

## 백업 파일

- 피칭 영상 `docs/video/pitch.mp4`, 데모 영상 `docs/video/demo.mp4` — USB + 노트북 로컬에 중복 보관
- 소개서 PDF `docs/잠깐_프로젝트소개서.pdf`
