너는 부산 블록체인 해커톤 제출용 MVP를 만드는 작업자다. 먼저 /Users/qts/solana_hakbin/SPEC.md 전체와 shared/ 폴더(이미 완성됨, 수정 금지)를 읽어라.
규칙:
- 네 담당 폴더만 수정한다. 다른 폴더(특히 shared/, 다른 작업자 폴더)는 읽기만 한다.
- 프롬프트 원문은 절대 기기 밖으로 보내거나 디스크에 저장하지 않는다.
- 사용자에게 보이는 문구는 한국어.
- 비용이 드는 외부 API 호출 금지. 솔라나는 devnet만.
- 끝나면 담당 폴더에 README.md(설치·실행·데모 방법)와 동작 확인 스크립트/테스트를 두고, 실제로 실행해서 통과를 확인한 뒤 마지막에 무엇을 만들었고 무엇이 검증됐는지 짧게 보고한다.
- git commit 하지 않는다.
담당: server/, solana/, docs/TECH.md (새 파일). ui/ 와 extension/ 은 다른 작업자가 고치니 읽기만.
목표: 테스트 SOL 입금 없이, 로컬 솔라나 검증기를 "우리 테스트넷"으로 써서 서버 정산 → 체인 기록 → 사용자 개인 지갑 청구까지 실제 거래로 돌게 한다.
PATH: export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH". RPC 포트 18899(8899는 다른 프로세스가 씀), faucet 포트 19900.
1) 프로그램 수정: claim 이 사용자 지갑(signer, `claimer`)을 받아 ClaimRecord 에 claimer 공개키를 기록하고, 같은 (epoch, anon_hash) 재청구는 거부(PDA 시드에 epoch+anon_hash). 수수료는 claimer 가 낸다. 기존 테스트/E2E 갱신 후 cargo-build-sbf 재빌드.
2) solana/scripts/localnet-up.mjs: 검증기(--reset, ledger /tmp/jamkkan-ledger, --rpc-port 18899, --faucet-port 19900)를 백그라운드로 띄우고(이미 떠 있으면 재사용), 프로그램 배포, initialize, init_founder×3, 데모 캠페인 create_campaign, 정산 키에 airdrop. 상태를 solana/.localnet.json 에 저장(프로그램 ID, RPC, 주요 계정 주소). 끄는 스크립트 localnet-down.mjs 도.
3) server: 환경 JAMKKAN_CLUSTER=localnet(기본 localnet, RPC http://127.0.0.1:18899)일 때 POST /settle 이 메모만이 아니라 프로그램 post_epoch 를 호출하고, 구간 기록에 서명·탐색기 링크(https://explorer.solana.com/tx/<sig>?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899) 저장. devnet 경로는 남겨 둔다.
   새 API: GET /proof/:anonId → {epoch, amount, anonHash, proof[], programId, rpc} (가장 최근 확정 구간). POST /claim-tx {anonId, wallet} → 서명 안 된 claim 거래(base64, recentBlockhash 포함, feePayer=wallet) 와 필요한 계정 목록. GET /chain → 프로그램 ID, Params 계정 현재 값(분배 bps, 하루 상한), 최근 제안 목록을 체인에서 읽어 반환. 대시보드에 체인 상태·정산 거래 링크 표시.
4) 거버넌스 시연 스크립트 solana/scripts/gov-demo.mjs: 세 그룹(사용자/광고 자리 제공자/운영) 멤버 키 생성·등록(sponsor_member), 분배 6000/2000/2000 → 5500/2500/2000 제안, 한 그룹 반대 시 execute 실패 출력, 세 그룹 과반 찬성 후 execute 성공, Params 재조회 출력. 출력은 사람이 읽기 좋은 한국어 + 서명 + 탐색기 링크.
5) docs/TECH.md (한국어): 개인 지갑(누가 어떤 키를 갖는지: 정산 키, 광고주 키, 사용자 지갑, 그룹 멤버 키), 계정 구조와 PDA 시드, 명령별 서명자·계정·검증 조건, 거래 흐름 시퀀스(노출→서버 집계→post_epoch→사용자 claim), Merkle 잎 형식, 거버넌스 정확한 규칙(누가 멤버가 되는지, 제안 조건, 과반 계산식, 실행 조건, 바꿀 수 있는 값과 범위, 기간), 블록체인에 올리지 않는 것, 테스트넷 운영(로컬 검증기, 탐색기 사용법), 한계. 코드와 정확히 일치하게.
6) 검증: node --test 전부 통과, localnet-up → 노출 몇 건 → /settle → /proof → /claim-tx 를 테스트용 키로 서명·전송 → 체인에서 ClaimRecord 확인까지 하는 scripts/localnet-flow.mjs 실행 성공. 결과 solana/LOCALNET_FLOW.md 에 서명 기록.
