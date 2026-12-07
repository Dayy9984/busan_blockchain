# 잠깐 체인 기술 메모

프로그램 아이디 `SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA`. 소스 `solana/programs/jamkkan/src/lib.rs`, 클라이언트 `solana/lib/program.mjs`. 클러스터는 로컬 검증기(기본)와 devnet만. 메인넷 주소는 거부한다.

숫자의 바이트 순서: 계정 필드·명령 인자·PDA 시드의 정수는 리틀 엔디언. 머클 잎 안의 `epoch`와 `points`만 빅 엔디언.

## 누가 어떤 키를 가지는가

키 파일은 `solana/.keys/`에 있다. 저장소에 넣지 않는다. `localnet-up.mjs`가 없으면 만든다.

| 키 | 파일 | 서명하는 명령 | 수수료·임대료 |
| --- | --- | --- | --- |
| 배포·권한 키 | `.keys/localnet-authority.json` | `initialize`, `init_founder`. 프로그램 배포 키페어. `execute` 시연에서도 서명만 한다 | `initialize`와 창립 멤버 계정 |
| 정산 키 | `.keys/settler.json` | `post_epoch`만. 서버 `POST /settle`이 이 파일로 서명 | 구간 계정 |
| 광고주 키 | `.keys/advertiser.json` | `create_campaign` | 캠페인 계정 임대료 + 예치(람포트) |
| 창립 멤버 | `.keys/founder-user.json`, `founder-provider.json`, `founder-ops.json` | 이후 `propose`, `vote`, `sponsor_member`의 스폰서. `init_founder` 당시에는 서명하지 않는다. 권한 키가 공개키만 넣는다 | 제안·투표 계정, 새 멤버 임대료 |
| 추가 멤버 | `.keys/member-user.json`, `member-provider.json`, `member-ops.json` | `gov-demo.mjs`가 만들고 `sponsor_member`에 같이 서명. 이후 `vote` | 자기 투표 계정 |
| 사용자 지갑 | 파일 없음. 청구자가 자기 키를 가진다 | `claim` | 거래 수수료와 `ClaimRecord` 임대료 |

한 공개키는 `member` PDA가 하나라 한 그룹에만 속한다. 정산 키·광고주 키·권한 키·사용자 지갑은 멤버가 아니다. 서버는 사용자 비밀키를 받지 않는다. `POST /claim-tx`는 서명하지 않은 거래를 주고, 지갑이 서명한다.

`Params.authority`와 `Params.settler`는 `initialize` 때 한 번 저장된다. 거버넌스로 바꾸지 않는다.

## 계정과 PDA 시드

시드는 프로그램 아이디로 만든다. 계정 데이터는 8바이트 판별자 `sha256("account:<이름>")` 앞 8바이트 + 본문.

| 계정 | 시드 | 본문 |
| --- | --- | --- |
| `Params` | `params` | authority 32, settler 32, user_bps u16, provider_bps u16, ops_bps u16, daily_cap u32, bump u8. 크기 75. 계정 공간 83 |
| `Registry` | `registry` | counts [u16; 3], founders [Pubkey; 3], bump u8. 크기 103 |
| `Member` | `member`, authority 공개키 | group u8, authority 32, bump u8. 크기 34 |
| `Campaign` | `campaign`, 광고주 공개키, id u64 리틀 엔디언 | advertiser, id, budget, cpm, bond (각 u64), bump. 크기 65. 잔액에 예치 람포트가 더해진다 |
| `EpochRecord` | `epoch`, epoch u64 리틀 엔디언 | epoch, merkle_root 32, user_total, provider_total, ops_total, poster, bump. 크기 97 |
| `ClaimRecord` | `claim`, epoch u64 리틀 엔디언, anon_hash 32 | epoch, anon_hash 32, amount u64, claimer 32, bump u8. 크기 81. 계정 공간 89 |
| `Proposal` | `proposal`, id u64 리틀 엔디언 | id, proposer, bps 3개, daily_cap, yes [u16; 3], no [u16; 3], executed, bump. 크기 64. 계정 공간 72 |
| `VoteRecord` | `vote`, 제안 계정 공개키, 투표자 공개키 | proposal, voter, approve, bump. 크기 66 |

`initialize` 초기값: bps 6000 / 2000 / 2000, `daily_cap` 300, 레지스트리 인원 0.

로컬 준비 스크립트의 데모 캠페인은 id 1, budget 1_000_000, cpm 12_000, bond 500_000 람포트. 서버 광고 단가(원)와 연결되지 않는다.

## 명령

공통: 명령 판별자는 `sha256("global:<이름>")` 앞 8바이트. 계정은 아래 순서.

### `initialize`

- 서명·수수료: `payer` (쓰기 가능).
- 계정: payer, params(생성), registry(생성), system.
- 인자: settler 공개키.
- 조건: params·registry 시드가 비어 있어야 한다. 권한 키는 payer, 정산 키는 인자 그대로 저장.

### `init_founder`

- 서명·수수료: `authority`. 창립자는 서명하지 않는다.
- 계정: authority, params, registry, member(생성), system.
- 인자: group u8, founder 공개키.
- 조건: group < 3. 서명자가 `Params.authority`. 그 그룹 `counts == 0`. 다른 그룹에 이미 있는 창립자와 공개키가 달라야 한다. 성공 시 해당 그룹 인원 1, founders[group] 기록, member PDA 생성.

### `sponsor_member`

- 서명: `sponsor`(쓰기 가능, 수수료), `member_authority`(서명은 하되 계정은 쓰기 불가).
- 계정: sponsor, sponsor의 member, member_authority, 새 member(생성), registry, system.
- 인자: group u8.
- 조건: group < 3. 스폰서 member의 group이 인자와 같다. 새 공개키의 member PDA가 없어야 한다. 레지스트리 해당 그룹 인원 + 1.

### `create_campaign`

- 서명·수수료·예치: `advertiser`.
- 계정: advertiser, campaign(시드만 검사, 이 명령이 `create_account`), system.
- 인자: id, budget, cpm, bond (u64).
- 조건: budget + bond > 0. 임대료 + 예치를 한 번에 넣어 프로그램 소유로 만든다. 인출 명령은 없다.

### `post_epoch`

- 서명·수수료: `settler`.
- 계정: params, settler, epoch_record(생성), system.
- 인자: epoch, merkle_root 32, user_total, provider_total, ops_total.
- 조건: 서명자 == `Params.settler`. 같은 epoch PDA가 있으면 생성이 거절된다(`already in use`). 합계가 bps나 잎 합과 맞는지는 검사하지 않는다. 토큰은 움직이지 않는다.

### `claim`

- 서명·수수료·임대료: `claimer` (사용자 지갑).
- 계정: claimer, epoch_record, claim_record(생성), system.
- 인자: epoch u64, anon_hash 32, amount u64, proof (borsh `Vec<[u8; 32]>`).
- 조건: proof 길이 ≤ 16. epoch_record.epoch == 인자 epoch. 잎 = `sha256(anon_hash || epoch 빅엔디언 8 || amount 빅엔디언 8)` 이 증명을 거쳐 `merkle_root`와 같다. 성공 시 `ClaimRecord.claimer`에 서명자 공개키를 적는다.
- 재청구: 시드가 `(epoch, anon_hash)`라 같은 쌍은 `init`이 `already in use`로 거절한다. 다른 지갑도 같은 쌍을 다시 만들지 못한다. amount가 `user_total` 이하인지는 보지 않는다. 증명이 맞으면 기록만 한다. 토큰 전송은 없다.

### `propose`

- 서명·수수료: `proposer`. 멤버여야 한다.
- 계정: proposer, 그 멤버, proposal(생성), system.
- 인자: id, user_bps, provider_bps, ops_bps (u16), daily_cap (u32).
- 조건: 세 bps 합 == 10000. daily_cap > 0. 같은 id PDA가 있으면 거절. 그룹은 가리지 않는다.

### `vote`

- 서명·수수료: `voter`. 멤버여야 한다.
- 계정: voter, member, proposal, vote_record(생성).
- 인자: approve bool.
- 조건: 제안이 아직 실행 전. 투표자 PDA가 없으면 1표. 멤버 그룹의 yes 또는 no에 1을 더한다. 실행된 제안은 거절.

### `execute`

- 서명: `crank`. 멤버일 필요 없다. 새 계정을 만들지 않아 임대료도 없다.
- 계정: crank, params, registry, proposal.
- 조건: 아직 실행 전. 그룹 3개 각각 `counts > 0` 이고 `yes * 2 > counts` (`saturating_mul`, u32). 반대표는 따로 거부권이 아니다. 찬성이 과반을 못 채우면 `each group needs a strict majority`. 성공 시 Params의 bps 3개와 daily_cap만 제안 값으로 바꾸고 `executed = true`.
- 기간·타임락·정족수 상한은 없다. 바꿀 수 있는 값은 `user_bps`, `provider_bps`, `ops_bps`, `daily_cap`뿐이다. authority와 settler는 그대로다. bps는 합 10000인 u16. daily_cap은 1 이상 u32.

## 거래 흐름

1. 확장이나 데모가 `POST /impressions`로 `campaignId`, `surface`, `anonId`, `ts`, `nonce`, `kind`만 보낸다.
2. 서버가 광고 단가로 전(0.01원)을 나눈다. 사용자 60%, 자리 제공자 20%, 나머지 운영. 하루 상한은 사람당 300P = 30_000전(한국 날짜). 같은 nonce는 한 번. 이 비율과 상한은 서버 `points.mjs` 상수다. 체인 `Params`를 읽지 않는다.
3. `POST /settle`이 아직 구간에 넣지 않은 노출을 모아 다음 epoch 번호를 매긴다. 사용자별 전 합으로 머클 트리를 만들고 루트와 세 몫 합계를 낸다.
4. `JAMKKAN_CLUSTER` 기본값은 `localnet`, RPC 기본값은 `http://127.0.0.1:18899`. 이 때 정산 키가 `post_epoch`만 보낸다. 메모 프로그램 거래는 보내지 않는다. 장부에는 메모 문자열을 계산값으로 남기고, 서명·탐색기 링크는 `post_epoch` 것이다. 링크 형식은 `https://explorer.solana.com/tx/<서명>?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899`.
5. `JAMKKAN_CLUSTER=devnet`이면 예전처럼 devnet 메모 거래만 보낸다. 프로그램 `post_epoch`는 호출하지 않는다. 호스트가 `api.devnet.solana.com` 또는 `devnet.solana.com`이 아니면 기록 보류.
6. 그 외 클러스터 이름은 기록 보류. 로컬 경로에서 RPC 호스트가 `127.0.0.1` 또는 `localhost`가 아니면 기록 보류.
7. 확정 구간은 상태 `기록됨`이고 서명이 있는 것이다. `GET /proof/:anonId`는 그중 epoch 번호가 가장 큰 구간만 본다. 그 구간에 식별자가 없으면 404. 이전 구간으로 내려가지 않는다. 응답: `epoch`, `amount`(잎의 전), `anonHash`(hex), `proof`(형제 hex 배열), `programId`, `rpc`.
8. `POST /claim-tx` 본문 `{anonId, wallet}`. 서버는 최근 블록 해시를 읽어 서명 없는 거래를 base64로 준다. `feePayer`는 wallet. 계정은 claimer, epochRecord, claimRecord, systemProgram. 사용자는 자기 키로 서명해 로컬 RPC로 보낸다.
9. 체인 `ClaimRecord`에 epoch, anon_hash, amount, claimer가 남는다.

대시보드 `GET /dashboard`는 `GET /chain`과 같은 체인 읽기를 보여 준다. 프로그램 아이디, 클러스터, RPC, bps, daily_cap, 정산 키, 최근 제안 최대 10개(id 내림차순), 정산 거래 링크. 체인 읽기 실패는 문장만 남기고 페이지는 연다. `GET /epochs`는 증명을 빼서 anonId가 목록에 나가지 않는다. 증명은 장부와 `POST /settle` 응답, `GET /proof`에만 있다.

## 머클

- `anon_hash = sha256(utf8(anonId))`. 원문 식별자는 잎과 거래에 없다.
- 잎 = `sha256(anon_hash || epoch u64 빅엔디언 || points u64 빅엔디언)`. points는 그 구간 사용자 몫의 전.
- 잎은 해시 바이트 순으로 정렬한다.
- 부모 = `sha256(바이트 순으로 작은 자식 || 큰 자식)`.
- 홀수 개는 마지막 노드를 그대로 올린다. 자기 자신과 짝짓지 않는다. 증명에는 그 층의 형제가 없으면 생략한다.
- 빈 구간 루트 = `sha256(빈 바이트)`.
- 체인 증명은 형제 해시만, 최대 16개. 서버 `verify`와 프로그램 `merkle::verify`가 같은 정렬 규칙이다.

## 거버넌스

멤버가 되는 길:

1. `initialize` 직후 권한 키가 그룹마다 `init_founder` 한 번. 그룹 0 사용자, 1 광고 자리 제공자, 2 운영. 창립자 세 공개키는 서로 달라야 한다.
2. 그 다음부터는 같은 그룹의 기존 멤버가 `sponsor_member`. 새 멤버도 서명해야 한다.

제안은 멤버 누구나. 합이 10000인 bps와 1 이상 daily_cap. 제안 id는 호출자가 고른다. 시연 스크립트는 `Date.now()`와 그 다음 값.

표는 제안당 멤버 1회. 과반 식은 그룹마다 `yes * 2 > 그 그룹 인원`. 인원 2면 찬성 2가 필요하다. 1이면 거짓이다. 한 그룹이라도 실패하면 `execute` 전체가 실패하고 Params는 그대로다. 세 그룹이 모두 만족하면 실행된다. 표를 바꾸는 명령은 없다. 실패 시연과 성공 시연은 제안을 둘 만든다.

`gov-demo.mjs`는 그룹당 창립 1명 + 스폰서 1명 = 2명으로 맞춘다. 사용자 그룹 전원 반대, 나머지 찬성이면 실행이 실패한다. 다음 제안은 여섯 표 모두 찬성 후 실행해 6000/2000/2000을 5500/2500/2000으로 바꾼다. daily_cap은 실행 전 값을 유지한다(초기 300). 이미 멤버가 더 있으면 과반이 깨질 수 있다.

## 체인에 올리지 않는 것

프롬프트, 주제·카테고리, 노출 원문, `anonId` 문자열, nonce, surface, 개별 클릭 시각, 머클 증명 원본(루트만), 서버 장부 JSON. 보상 토큰·원화 이동도 없다. `claim`은 장부 계정만 만든다.

## 테스트넷 운영

```bash
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
cd solana && npm install
cargo-build-sbf --manifest-path programs/jamkkan/Cargo.toml
node scripts/localnet-up.mjs
```

검증기: `solana-test-validator --reset --ledger /tmp/jamkkan-ledger --rpc-port 18899 --faucet-port 19900 --gossip-port 18998 --dynamic-port-range 19010-19080`. 이미 `getHealth`가 ok면 재사용하고 원장을 지우지 않는다. 포트 18899를 다른 프로세스가 쓰면 시작하지 않는다. 8899는 이 데모가 쓰지 않는다. 로그 `/tmp/jamkkan-validator.log`.

준비 순서: 권한 키에 20 SOL이 되도록 로컬 에어드롭, 프로그램 배포, `initialize`(없을 때만), `init_founder`×3(비어 있을 때만), 데모 캠페인, 창립·정산 키가 2 SOL 미만이면 에어드롭. 주소는 `solana/.localnet.json`.

끄기: `node scripts/localnet-down.mjs`. 명령줄에 `solana-test-validator`가 있는 18899 프로세스만 종료한다.

탐색기: 솔라나 탐색기에서 클러스터를 Custom, URL을 `http://127.0.0.1:18899`로 둔다. 거래 링크는 위 customUrl 형식. 브라우저가 이 기기에서 열려 있어야 로컬 RPC를 본다.

거버넌스 시연: `node scripts/gov-demo.mjs`. 전체 흐름(노출 3건, 정산, 증명, 청구, 재청구 거부, ClaimRecord 확인): `node scripts/localnet-flow.mjs`. 성공 시 서명은 `solana/LOCALNET_FLOW.md`.

서버:

```bash
cd server
JAMKKAN_CLUSTER=localnet node src/index.mjs
```

포트 47800. `JAMKKAN_DATA`로 장부 경로. devnet 메모 경로를 쓰려면 `JAMKKAN_CLUSTER=devnet`.

## 한계

- 정산 키는 아무 루트와 합계나 `post_epoch`에 넣을 수 있다. 체인에 잎이 없어 서버 장부를 믿지 않으면 증명을 검증해도 금액의 출처는 확인되지 않는다.
- `claim`은 구간 `user_total`과 청구 합을 맞추지 않는다. 증명이 맞는 금액은 모두 기록된다.
- 서버 60/20/20과 하루 300P는 온체인 Params와 별개다. 거버넌스로 bps를 바꿔도 적립식은 그대로다. 온체인 `daily_cap` 300은 적립에 쓰이지 않는다.
- 캠페인에 넣은 람포트는 빼는 명령이 없다.
- 보상은 SOL이나 토큰으로 지급되지 않는다. ClaimRecord는 누가 얼마를 청구했는지의 기록이다.
- 같은 epoch를 두 번 올리면 PDA 충돌로 기록 보류가 된다. 검증기를 `--reset`했는데 서버 장부를 지우지 않으면 번호가 어긋날 수 있다. 흐름 스크립트 장부는 `server/data/localnet-flow.json`이다.
- `gov-demo`를 반복하면 추가 멤버 등록은 건너뛰지만, 예전에 인원을 더 늘렸으면 2표로 과반이 안 된다.
- 로컬 검증기와 `scripts/localnet-e2e.mjs`(기본 RPC 8899, 같은 원장 경로)를 동시에 쓰면 원장이 충돌한다.
