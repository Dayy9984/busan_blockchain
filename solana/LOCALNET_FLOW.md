# 로컬 테스트넷 청구 흐름

상태: 통과
시각: 2026-12-11T01:33:07.571Z
RPC: http://127.0.0.1:18899
프로그램: SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA
구간: 2
머클 루트: 2b78ad112b580f30efecf5f39876dcdd1001dca449dd68a3c7d522421519de72
사용자 몫(전): 900
익명 해시: 828baee0bb23ba8de80303323edc38b4615c9fda4f9db5929ab8d0100b3168d9
사용자 지갑: BQkLHMDzp27MUL1XVD91An6wpyyDuBV6bBE5dfFgexcj
사용자 잔액: 0 → 0 (0 SOL, 변동 없음)
정산 키: J8JZTk1jfXhiPD5Eydd5w7EEG9Pef9XwuvBCQZwuVWoY
정산 키 잔액: 1998373320 → 1996853000
ClaimRecord 청구자: BQkLHMDzp27MUL1XVD91An6wpyyDuBV6bBE5dfFgexcj
ClaimRecord 금액: 900

## 체인에서 읽은 Params
- 분배 bps: 6000 / 2000 / 2000
- 하루 상한: 300
- 정산 키: J8JZTk1jfXhiPD5Eydd5w7EEG9Pef9XwuvBCQZwuVWoY

## 서명
- post_epoch: hicR7awF3kEgdCF5xwDd2hKYqUvWrvE6Bz2z4njGRkScX6X36ACTaJoXfVP4Cbqae9VqnL3nB7SSpSLEynneLPk
  https://explorer.solana.com/tx/hicR7awF3kEgdCF5xwDd2hKYqUvWrvE6Bz2z4njGRkScX6X36ACTaJoXfVP4Cbqae9VqnL3nB7SSpSLEynneLPk?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899
- claim: 4X2LaRt6Wh3f3JTScwGwBrkeBJW3zs3XaGzCY96L9u2DekgAgMwdyobBCfH7psuKnuHiQzaAdR85NnZhBbkEDmN3
  https://explorer.solana.com/tx/4X2LaRt6Wh3f3JTScwGwBrkeBJW3zs3XaGzCY96L9u2DekgAgMwdyobBCfH7psuKnuHiQzaAdR85NnZhBbkEDmN3?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899
- 같은 구간·해시 재청구: 거부됨 (already in use)

## 재청구 오류
```
/claim-submit 실패 400 청구 거래를 보내지 못했습니다. Simulation failed. 
Message: Transaction simulation failed: Error processing Instruction 0: custom program error: 0x0. 
Logs: 
[
  "Program SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA invoke [1]",
  "Program log: Instruction: Claim",
  "Program 11111111111111111111111111111111 invoke [2]",
  "Allocate: account Address { address: CYvqBXvQTjE9JkiWbL9mNoEB4PGByFVSGyQ8VKw1UN31, base: None } already in use",
```
