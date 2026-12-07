# 잠깐 솔라나

체인에 올리는 것은 구간 번호, 머클 루트, 사용자·제공자·운영 합계뿐이다. 프롬프트, 카테고리, `anonId` 원문은 올리지 않는다. 잎은 `sha256(sha256(anonId) || epoch || points)`이고, 포인트 청구는 증명 확인만 한다. 보상 토큰은 움직이지 않는다.

프로그램 아이디 `SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA`. `target/deploy/jamkkan-keypair.json`의 공개키와 `declare_id!`, `Anchor.toml`이 같다. 클러스터는 devnet과 로컬 검증기만 쓴다. 메인넷은 거부한다.

## 준비

이 기기에는 `anchor` CLI가 없다. 솔라나 CLI 4.4.2는 기본 PATH에 없다.

```bash
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
cd solana
npm install
cargo-build-sbf --manifest-path programs/jamkkan/Cargo.toml
```

`cargo-build-sbf`는 `cargo +1.95.0-sbpf-solana-v1.57`를 부른다. rustup의 `cargo`가 앞에 있어야 한다. 홈브루 `cargo`나 플랫폼 도구 `cargo`가 먼저 있으면 `+toolchain`을 거절한다. 툴체인은 `rustup toolchain list`에 `1.95.0-sbpf-solana-v1.57`이 있어야 한다.

산출물은 `solana/target/deploy/jamkkan.so`다.

## 명령

| 명령 | 하는 일 |
| --- | --- |
| `initialize` | `Params` 6000/2000/2000 bps, 하루 상한 300. 정산 키 저장 |
| `init_founder` | 그룹(0 사용자, 1 제공자, 2 운영)마다 창립 멤버 한 명 |
| `create_campaign` | 광고비+보증금을 캠페인 계정에 예치 |
| `post_epoch` | 머클 루트와 세 몫 합계 기록. 정산 키만 호출 |
| `claim` | 증명 확인 후 포인트 장부만 확정 |
| `propose` / `vote` / `execute` | 세 그룹 각각 찬성×2 > 인원일 때만 `Params` 변경 |

호출은 `@solana/web3.js`로 직접 인코딩한다. 판별자는 `sha256("global:<이름>")`의 앞 8바이트다.

## 로컬 검증

`127.0.0.1:8899`가 비어 있어야 한다. 검증기를 띄우고, 프로그램을 배포하고, 위 명령을 순서대로 호출한 뒤 검증기를 끈다. 결과는 `E2E_RESULT.md`에 서명과 함께 남는다.

```bash
cd solana
node --test test/*.test.mjs
node scripts/localnet-e2e.mjs
```

`8899`가 이미 쓰이면 `JAMKKAN_RPC_PORT=18899 node scripts/localnet-e2e.mjs`처럼 빈 포트로 바꾼다. 호스트 기본값은 `127.0.0.1`이다.

## devnet

정산 키는 `solana/.keys/settler.json`이다. 잔액이 배포·초기화·구간 기록에 필요한 금액보다 적으면 주소와 필요한 SOL만 출력하고 끝난다. 에어드롭은 하지 않는다. 잔액이 충분하고 서버 장부에 구간이 있으면 배포, `initialize`, 최신 구간 `post_epoch`, 메모 거래를 보내고 체인에서 다시 읽어 확인한다.

```bash
cd solana
node scripts/devnet-all.mjs
```

장부 기본 경로는 `server/data/ledger.json`이다. `JAMKKAN_DATA`로 바꿀 수 있다.

## 거래 대조

메모 거래를 조회해 `root` / `u` / `p` / `o`를 장부에서 다시 계산한 값과 비교한다. 맞으면 `검증 일치`, 아니면 `검증 불일치`.

```bash
cd solana
node verify.mjs <서명>
```

`SOLANA_RPC`가 없으면 localnet `127.0.0.1:8899`를 먼저 보고, 없으면 devnet을 본다.

## 메모 형식

`settle.mjs`와 devnet 스크립트가 같은 문자열을 남긴다.

```text
jamkkan:v1:epoch=<구간>:root=<hex>:u=<사용자 전>:p=<제공자 전>:o=<운영 전>
```

전은 0.01원이다. 서버 `POST /settle`은 `settle.mjs`의 메모 기록을 호출한다.
