담당: solana/ 폴더만 (server/는 읽기만, 꼭 필요한 최소 연결만 server/src 에 허용).
목표: "솔라나에 정말 올라갔고 검증된다"를 증명하는 경로를 만든다.
PATH에 ~/.local/share/solana/install/active_release/bin 을 추가해서 solana, solana-test-validator, cargo-build-sbf 를 쓴다. anchor CLI는 없다.
1) 프로그램 ID 맞추기: solana/target/deploy/jamkkan-keypair.json 의 공개키로 lib.rs 의 declare_id! 와 Anchor.toml 을 바꾸고 cargo-build-sbf 로 다시 빌드한다.
2) 로컬 검증기 통합 테스트 solana/scripts/localnet-e2e.mjs:
   - solana-test-validator --reset 를 백그라운드로 띄우고(--quiet, 포트 8899, ledger는 /tmp/jamkkan-ledger), 프로그램을 배포(solana program deploy)한다.
   - @solana/web3.js 로 Anchor 명령을 직접 인코딩해서 호출(판별자 = sha256("global:<이름>")의 앞 8바이트, borsh 직렬화). initialize → init_founder ×3 → create_campaign → post_epoch(서버 merkle 모듈로 만든 루트) → claim(증명 포함, 잘못된 증명은 실패해야 함) → propose/vote/execute(세 그룹 과반 통과, 한 그룹 반대 시 실패).
   - 계정 데이터를 다시 읽어 루트·합계·Params 값이 기대값과 같은지 확인. Memo 거래도 하나 보내고 거래를 다시 조회해 메모 문자열의 루트가 서버 계산값과 같은지 확인.
   - 끝나면 검증기를 끈다. 결과를 solana/E2E_RESULT.md 에 서명과 함께 기록.
3) devnet 한 번에 실행 스크립트 solana/scripts/devnet-all.mjs: 정산 키(solana/.keys/settler.json)에 SOL이 있으면 프로그램 배포 → initialize → 서버 장부의 최신 구간 post_epoch + memo → 체인에서 다시 읽어 검증 → 탐색기 링크 출력. SOL이 없으면 필요한 금액과 키 주소를 안내하고 종료(배포에 필요한 SOL을 계산해서 알려줄 것).
4) solana/verify.mjs <서명>: devnet/localnet 거래를 조회해 메모의 root/u/p/o 를 서버 장부(server/data/ledger.json 또는 JAMKKAN_DATA)에서 다시 계산한 값과 비교, "검증 일치/불일치" 출력.
비용 드는 외부 API 금지. 메인넷 금지.
