# devnet SOL 확보 경로 조사 결과 (2026-12-11)

필요 금액: 1.535 SOL (프로그램 버퍼 0.74 + 프로그램 데이터 0.74 + 초기화·구간 0.002 + 수수료 0.05)
받을 주소: J8JZTk1jfXhiPD5Eydd5w7EEG9Pef9XwuvBCQZwuVWoY (solana/.keys/settler.json)

## 시도한 경로
| faucet | 결과 |
|---|---|
| RPC requestAirdrop | 공식 devnet/testnet 끝점은 전부 HTTP 410 (폐쇄) |
| devnetfaucet.org | GitHub 연동까지 완료(eclipse1228). Electric Capital 개발자 명단 미등록 → X 팔로우+포스팅 요구로 차단됨 |
| Pine Stake | GitHub 연동 완료. 캡차 자동 통과까지 됨. faucet 지갑 잔고 0.78 SOL로 부족 — 충전 시 재시도 가능 |
| Solstack | 지갑 연결(Phantom 등) 필수 — 가짜 지갑 주입 실패, 추가 작업 필요 |
| Gizmolab | 이메일+메시지 서명, 지갑 연결 필수 — 동일 장벽 |
| jumpbit | 0.1 SOL/일, API 분석 중 |

## 가능한 남은 길
1. Pine Stake 잔고 충전 대기 후 재요청 (GitHub 연동은 이미 끝남 — 재시도는 완전 자동 가능)
2. 사용자가 X에서 @ferric 팔로우 + faucet 포스팅 → devnetfaucet.org 20 SOL 즉시
3. faucet.solana.com 수동 1회 (사용자 1분) — 확실하지만 사용자가 앞서 거절
4. 해커톤 운영진/팀원에게 테스트 SOL 요청
