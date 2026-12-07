# 로컬 테스트넷 청구 흐름

상태: 통과
시각: 2026-12-07T06:12:39.104Z
RPC: http://127.0.0.1:18899
프로그램: SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA
구간: 1
머클 루트: 2b4c805b06571ae5ad69561472f40c98e94a7f7415126a5454313ea8c98bbc49
사용자 몫(전): 900
익명 해시: 049ee08bd40a6cd85dc1a0a537fc45fbff83b9bf5bd6efbfb4853bef41e70555
사용자 지갑: EyjzHZ9MTwBth5A5q3v3uvMwHK5HmA36AtaRrJrw1D3X
ClaimRecord 청구자: EyjzHZ9MTwBth5A5q3v3uvMwHK5HmA36AtaRrJrw1D3X
ClaimRecord 금액: 900

## 체인에서 읽은 Params
- 분배 bps: 6000 / 2000 / 2000
- 하루 상한: 300
- 정산 키: J8JZTk1jfXhiPD5Eydd5w7EEG9Pef9XwuvBCQZwuVWoY

## 서명
- post_epoch: 4BCC1XPhGb5wdL1yR3otGzYfNTQsrSGYJRztLLMSMTDUonJFAUohjNP6TfDLLijmVResnndP9p8zeCyBkUiUqmDJ
  https://explorer.solana.com/tx/4BCC1XPhGb5wdL1yR3otGzYfNTQsrSGYJRztLLMSMTDUonJFAUohjNP6TfDLLijmVResnndP9p8zeCyBkUiUqmDJ?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899
- claim: egXZ5YS9ZTS7EQe2E2GYM2Jw9agtok1Dn4upYk325epXeNRo3X9eFWADxXXMb3CcqDY8FeVLDNQ3ZanE1SgjujT
  https://explorer.solana.com/tx/egXZ5YS9ZTS7EQe2E2GYM2Jw9agtok1Dn4upYk325epXeNRo3X9eFWADxXXMb3CcqDY8FeVLDNQ3ZanE1SgjujT?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899
- 같은 구간·해시 재청구: 거부됨 (already in use)

## 재청구 오류
```
Simulation failed. 
Message: Transaction simulation failed: Error processing Instruction 0: custom program error: 0x0. 
Logs: 
[
  "Program SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA invoke [1]",
  "Program log: Instruction: Claim",
  "Program 11111111111111111111111111111111 invoke [2]",
  "Allocate: account Address { address: BXTCRHheEHUjp9D3vH6eKnZ7BLuAcACCdcTGZkuF4Jun, base: None } already in use",
```
