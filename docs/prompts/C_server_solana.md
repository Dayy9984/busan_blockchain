담당: server/ 와 solana/.
SPEC.md의 "서버"와 "솔라나" 절을 구현하라.
- server: Node 22. 의존성은 최소(hono 또는 node:http 직접). 저장은 JSON 파일 또는 node:sqlite. 포트 8787, CORS 허용.
- Merkle: 잎 = sha256(sha256(anonId) || epoch || points), 정렬된 쌍 해시. 증명 생성 함수와 검증 함수, 테스트 포함.
- 대시보드 HTML(서버에서 렌더): 캠페인별 노출·클릭·지출, 분배(사용자 60/제공자 20/운영 20) 합계, 정산 기록(devnet 탐색기 링크), 카테고리 집계는 50건 미만 '기타'.
- solana: 먼저 `solana`, `anchor` CLI 설치 여부 확인. 없으면 설치를 시도하되 10분 넘게 걸리면 포기하고 대체안으로 간다.
  1) Anchor 프로그램 소스 solana/programs/jamkkan (create_campaign, post_epoch, claim 기록, Params + propose/vote 세 그룹 과반). 빌드 가능하면 빌드, 안 되면 소스와 설명만.
  2) 실제 동작 경로: solana/settle.mjs — @solana/web3.js로 devnet에 Memo 거래로 정산 루트 기록. 키는 solana/.keys/settler.json(깃 무시)에 생성, devnet airdrop 시도(실패하면 안내 메시지와 함께 '기록 보류' 상태로 저장). 서버 /settle이 이 모듈을 호출.
- .gitignore에 키 파일·데이터 파일 추가.
- 테스트: node --test (Merkle, 하루 상한, 중복 nonce, 분배 합계, /settle 드라이런).
