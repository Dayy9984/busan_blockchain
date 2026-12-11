# 데모데이 시연 폴백 절차 (2026-12-15)

행사장 네트워크가 불안정할 때를 대비한 우선순위 절차.

## 시연 순서 (정상)

1. Gemini·Claude 웹에서 질문 → 생각 중 오버레이 광고 카드 → 5초 뒤 적립
2. 포인트 탭 → 개인 지갑 → 청구 서명(사용자는 SOL 불필요, 수수료 운영 대납)
3. Solana Explorer에서 청구 거래 확인
4. 서버 대시보드 `/dashboard` (클러스터 배지 확인)
5. 거버넌스 투표 터미널 로그

## 네트워크 상태별 플랜

| 상황 | 대응 |
|---|---|
| devnet RPC 지연 | `.localnet.json` / 서버 `JAMKKAN_CLUSTER`를 localnet으로 되돌리고 로컬 검증기 시연으로 전환. 탐색기는 `?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899` |
| 행사장 인터넷 전면 다운 | 전부 로컬로 동작: 서버(47800) + 검증기(18899) + 확장 데모 모드는 오프라인 가능 |
| 장비 고장 | `docs/video/demo.mp4` 최종 녹화 영상 재생 (이번 버전은 실사용 녹화) |

## 시작 전 체크리스트

- [ ] 서버: `node server/src/index.mjs` → `curl localhost:47800/dashboard` 200
- [ ] 검증기(devnet이면 생략): `solana-test-validator --rpc-port 18899 --faucet-port 19900`
- [ ] 확장 설치 + 동의 완료 상태
- [ ] 포인트 탭 지갑 생성됨 (청구 시연용)
- [ ] Gemini·Claude 로그인 유지 확인
- [ ] 발표 자료 `docs/deck/index.html` (프레젠테이션 모드는 파일 직접 열기)

## 백업 파일

- 피칭 영상 `docs/video/pitch.mp4`, 데모 영상 `docs/video/demo.mp4` — USB + 노트북 로컬에 중복 보관
- 소개서 PDF `docs/잠깐_프로젝트소개서.pdf`
