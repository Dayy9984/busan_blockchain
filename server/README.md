# 잠깐 서버

Node 22. 의존성 없이 `node:http`로 동작한다. 정산 서명만 `solana/settle.mjs`(`@solana/web3.js`, devnet)를 호출한다.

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
- 환경 변수: `PORT`, `HOST`, `JAMKKAN_DATA`(기본 `server/data/ledger.json`)

## 데모

```bash
curl -s http://127.0.0.1:47800/ads
curl -s -X POST http://127.0.0.1:47800/impressions \
  -H 'content-type: application/json' \
  -d '{"anonId":"demo-user","campaignId":"c_busan_fe","surface":"web","kind":"view","ts":1765076400000,"nonce":"demo-1"}'
curl -s http://127.0.0.1:47800/balance/demo-user
curl -s -X POST http://127.0.0.1:47800/settle -H 'content-type: application/json' -d '{"dryRun":true}'
```

`dryRun`이 없으면 devnet 메모 거래로 루트를 기록한다. 에어드롭이 실패하면 상태는 `기록 보류`이고, 응답의 정산 키에 devnet SOL을 넣은 뒤 `POST /settle`을 다시 호출하면 같은 구간을 재전송한다.

포인트는 1P = 1원. 노출비는 `cpmKrw / 1000`, 클릭비는 `cpcKrw`. 사용자 60%, 자리 제공자 20%, 운영 20%. 사람당 하루 300P(한국 시간), 같은 `nonce`는 한 번만 받는다.

## 확인

```bash
cd server && npm test
```

`node --test`로 머클 증명, 하루 상한, 중복 nonce, 분배 합계, `/settle` 드라이런을 검사한다. 테스트는 devnet에 접속하지 않는다.
