# 잠깐 서버

Node 22. 의존성 없이 `node:http`로 동작한다. 체인 서명과 조회는 `solana/`의 `@solana/web3.js`를 읽는다. 기본 클러스터는 로컬 검증기(`JAMKKAN_CLUSTER=localnet`, RPC `http://127.0.0.1:18899`)다.

받는 필드는 `campaignId`, `surface`, `anonId`, `ts`, `nonce`, `kind`뿐이다. 프롬프트와 주제 분류 결과는 저장하지 않는다.

## 설치

```bash
cd solana && npm install
cd ../server
```

서버 폴더에는 설치할 패키지가 없다. 테스트와 실제 정산이 솔라나 패키지를 읽는다.

## 실행

```bash
cd server
node src/index.mjs
```

- 주소: `http://127.0.0.1:47800`
- 대시보드: `http://127.0.0.1:47800/dashboard`
- 환경 변수: `PORT`, `HOST`, `JAMKKAN_DATA`(기본 `server/data/ledger.json`), `JAMKKAN_CLUSTER`(기본 `localnet`), `JAMKKAN_RPC`

## 데모

```bash
curl -s http://127.0.0.1:47800/ads
curl -s -X POST http://127.0.0.1:47800/impressions \
  -H 'content-type: application/json' \
  -d '{"anonId":"demo-user","campaignId":"c_busan_fe","surface":"web","kind":"view","ts":1765076400000,"nonce":"demo-1"}'
curl -s http://127.0.0.1:47800/balance/demo-user
curl -s -X POST http://127.0.0.1:47800/settle -H 'content-type: application/json' -d '{"dryRun":true}'
```

`dryRun`이 없으면 기본값은 로컬 검증기의 `post_epoch`다. 검증기는 `solana/scripts/localnet-up.mjs`로 먼저 띄운다. 구간 기록에 서명과 탐색기 링크가 남고, 대시보드는 체인 상태와 그 링크를 보여 준다. `JAMKKAN_CLUSTER=devnet`이면 예전처럼 devnet 메모 거래만 보낸다. 에어드롭이나 전송이 실패하면 상태는 `기록 보류`이고, 같은 `POST /settle`이 그 구간을 다시 낸다.

```bash
curl -s http://127.0.0.1:47800/chain
curl -s http://127.0.0.1:47800/proof/demo-user
curl -s -X POST http://127.0.0.1:47800/claim-tx \
  -H 'content-type: application/json' \
  -d '{"anonId":"demo-user","wallet":"<사용자 공개키>"}'
```

`GET /proof/:anonId`는 가장 최근 확정 구간의 `{epoch, amount, anonHash, proof, programId, rpc}`다. `POST /claim-tx`는 수수료 지불자가 사용자 지갑인 서명 없는 거래를 base64로 준다. 노출부터 청구까지 한 번에 보려면 `solana`에서 `node scripts/localnet-flow.mjs`를 실행한다.

포인트는 1P = 1원. 노출비는 `cpmKrw / 1000`, 클릭비는 `cpcKrw`. 사용자 60%, 자리 제공자 20%, 운영 20%. 사람당 하루 300P(한국 시간), 같은 `nonce`는 한 번만 받는다.

## 확인

```bash
cd server && npm test
```

`node --test`로 머클 증명, 하루 상한, 중복 nonce, 분배 합계, `/settle` 드라이런, 증명·미서명 청구 거래·체인 조회를 검사한다. 테스트는 검증기에 접속하지 않는다. 체인 테스트는 `solana/node_modules`의 `@solana/web3.js`를 읽으므로 `cd solana && npm install`이 먼저다.
