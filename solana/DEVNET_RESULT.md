# devnet 검증 결과 (2026-12-11)

프로그램을 Solana devnet에 실제 배포하고 정산 기록·사용자 청구·거버넌스까지 전부 실제 거래로 실행했다. 모든 링크는 Solana Explorer에서 확인 가능하다.

## 배포

- 프로그램: [`SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA`](https://explorer.solana.com/address/SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA?cluster=devnet)
- 정산 키: `J8JZTk1jfXhiPD5Eydd5w7EEG9Pef9XwuvBCQZwuVWoY` (faucet.solana.com GitHub 인증 에어드롭 2.5 SOL 사용)
- initialize: [`FGvjA1zHVUs6bLVgbR52PW5oCzN3Y88sW51Ytgc1ZYrSYLKzX98Lr7WyYW9K8eNBLNsz7ohE48cMt22Nhav8ocL`](https://explorer.solana.com/tx/FGvjA1zHVUs6bLVgbR52PW5oCzN3Y88sW51Ytgc1ZYrSYLKzX98Lr7WyYW9K8eNBLNsz7ohE48cMt22Nhav8ocL?cluster=devnet)

## 정산 기록 (post_epoch + 메모)

- 구간 1 post_epoch: [`3A9iM9eYEe21G4kCBzEMDLb39tajPNQ6pDHtpW11HKFWLQuRY3h1in3YryQ4D7rQWdEm55N62FL17zjx2B4yrgxK`](https://explorer.solana.com/tx/3A9iM9eYEe21G4kCBzEMDLb39tajPNQ6pDHtpW11HKFWLQuRY3h1in3YryQ4D7rQWdEm55N62FL17zjx2B4yrgxK?cluster=devnet)
- 구간 1 계정: [`ErDuh51yUw9ZGhokWTJjyybYkHH5Rq1MWeSxJc8g8oAj`](https://explorer.solana.com/address/ErDuh51yUw9ZGhokWTJjyybYkHH5Rq1MWeSxJc8g8oAj?cluster=devnet)
- 구간 1 메모: [`4PF2abLdyPPT16ScMuTKvZbTUycqN6LRDKou5bgekM5okTfFm5sPWS98Zr7AhXUsSQmHkWDir3xS4FtpAP9WazPJ`](https://explorer.solana.com/tx/4PF2abLdyPPT16ScMuTKvZbTUycqN6LRDKou5bgekM5okTfFm5sPWS98Zr7AhXUsSQmHkWDir3xS4FtpAP9WazPJ?cluster=devnet)
- 구간 2 메모(서버 /settle): [`3iBggU6ZWJLLv63mSWqmyAvgFuNQisQrEvVTuWphb44Uy5HuayXZX2YfQVEr92GHxqFAzr8i73JL1faNFDpJmo2B`](https://explorer.solana.com/tx/3iBggU6ZWJLLv63mSWqmyAvgFuNQisQrEvVTuWphb44Uy5HuayXZX2YfQVEr92GHxqFAzr8i73JL1faNFDpJmo2B?cluster=devnet)
- 구간 2 post_epoch: [`5wGAjJCyrNPcJpYpZCVyYXrdUSBm8Dv23A6sUEgbYvayy8MZoSCi9Ao3fiPucJ1wbSo3pAyLxkLuUMsvBeY2c1px`](https://explorer.solana.com/tx/5wGAjJCyrNPcJpYpZCVyYXrdUSBm8Dv23A6sUEgbYvayy8MZoSCi9Ao3fiPucJ1wbSo3pAyLxkLuUMsvBeY2c1px?cluster=devnet) · 구간 2 계정: [`EVvxeRNKzugSUsk1wTUMbX8HtYUGZ8LP5AzvAirg683W`](https://explorer.solana.com/address/EVvxeRNKzugSUsk1wTUMbX8HtYUGZ8LP5AzvAirg683W?cluster=devnet)
- 체인에서 다시 읽은 루트·합계가 서버 장부와 일치함을 확인했다.

## 사용자 청구 (수수료 대납)

- 지갑 `41maY56BvYK8Vs15hm6FuCYMivkQ4GXDatnGKBzmfkF1` (잔액 0, SOL 없음)
- 사용자는 서명만 하고, 거래 수수료와 ClaimRecord 임대료는 정산 키가 냈다 (feePayer = settler).
- 청구 거래: [`4MdMijcF3smDvfur5kGfDB2AnnHKzFtA4pWjJ9LQJPEBNyNTzxMm7Pk1jUxaY6gaDfzogMWAyWMTZTwnKCiWGC5E`](https://explorer.solana.com/tx/4MdMijcF3smDvfur5kGfDB2AnnHKzFtA4pWjJ9LQJPEBNyNTzxMm7Pk1jUxaY6gaDfzogMWAyWMTZTwnKCiWGC5E?cluster=devnet) — finalized, 오류 없음

## 거버넌스 (devnet-gov.mjs)

- 창립자 3명·멤버 3명을 세 그룹에 등록 (멤버는 그룹 창립자의 추천 거래로 가입)
- 펀딩: [`4jHNMRidRpCM6YAv2EXUxo14HojDhi5Ed9ZFXB56MU1vvE2yxXB9YMB9VvygrkpfAkM8geR25BtNro4xHHvp1cqm`](https://explorer.solana.com/tx/4jHNMRidRpCM6YAv2EXUxo14HojDhi5Ed9ZFXB56MU1vvE2yxXB9YMB9VvygrkpfAkM8geR25BtNro4xHHvp1cqm?cluster=devnet)
- 반대 시연 제안 [`55F5HjjPRkWBz7GDmJJ2MBKFyNEBpfWnQsbkbYy5XrenGY1DWbwpSyHc7dH17UFBYLogXrGZQXbcuAE5S9gqxHBJ`](https://explorer.solana.com/tx/55F5HjjPRkWBz7GDmJJ2MBKFyNEBpfWnQsbkbYy5XrenGY1DWbwpSyHc7dH17UFBYLogXrGZQXbcuAE5S9gqxHBJ?cluster=devnet): 사용자 그룹 2표 반대 → 실행 거래가 체인에서 거절됨 (`NotMajority`, lib.rs:221)
- 과반 제안 [`5CJyoADo9So7U8JPzVupB8UqLAPbHybL8o47LU5X1WLVAxhpF9es5qEae6RpJYr2xJu9PbV7jETNfWfdMpEAKUm3`](https://explorer.solana.com/tx/5CJyoADo9So7U8JPzVupB8UqLAPbHybL8o47LU5X1WLVAxhpF9es5qEae6RpJYr2xJu9PbV7jETNfWfdMpEAKUm3?cluster=devnet): 세 그룹 전원 찬성(2/2/2)
- 실행: [`4v6p7wUJptR4ZWdpaBTsodWEyHPmNwHnu63qXRJirpjHzdtuxhGdexmNGfLSpNPLacNJbyzPfZADyqCCwPvyCrw9`](https://explorer.solana.com/tx/4v6p7wUJptR4ZWdpaBTsodWEyHPmNwHnu63qXRJirpjHzdtuxhGdexmNGfLSpNPLacNJbyzPfZADyqCCwPvyCrw9?cluster=devnet) → 분배가 6000/2000/2000에서 5500/2500/2000으로 바뀐 것을 체인에서 다시 읽어 확인

## 재현

```bash
# 정산·메모 재검증
node solana/verify.mjs 4PF2abLdyPPT16ScMuTKvZbTUycqN6LRDKou5bgekM5okTfFm5sPWS98Zr7AhXUsSQmHkWDir3xS4FtpAP9WazPJ

# 서버를 devnet 모드로
JAMKKAN_CLUSTER=devnet node server/src/index.mjs

# 거버넌스 시연 재실행 (멱등)
node solana/scripts/devnet-gov.mjs
```
