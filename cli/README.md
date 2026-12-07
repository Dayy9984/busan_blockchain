# 잠깐 CLI (`jamkkan`)

Claude Code가 답을 만드는 동안 공식 상태 표시줄에 광고를 띄우고, 노출·클릭 포인트를 로컬에 쌓는다. 프롬프트 원문은 저장하지 않고 서버로 보내지 않는다. 서버(`http://localhost:47800`)가 꺼져 있으면 로컬에서 포인트를 계산하고 큐에 넣었다가 나중에 보낸다.

Node.js 22 이상. 외부 패키지 없음. 공용 분류·광고 선택은 `shared/`를 상대 경로로 불러 쓴다.

## 실행

저장소 루트가 아니라 이 폴더 기준으로 실행해도 된다.

```bash
node bin/jamkkan.js help
node bin/jamkkan.js demo
node --test
```

`npm link`로 `jamkkan` 명령을 만들 수 있다. `install`은 링크 없이도 된다. 등록되는 명령은 현재 `node`와 이 스크립트의 절대 경로다.

```bash
cd cli
npm link
jamkkan demo
```

## Claude Code에 등록

```bash
node bin/jamkkan.js install
node bin/jamkkan.js uninstall
```

`~/.claude/settings.json`에 다음을 병합한다.

- `statusLine`: `{ "type": "command", "command": "... jamkkan.js statusline", "refreshInterval": 1 }`
- `hooks.UserPromptSubmit`: stdin JSON의 `prompt`를 기기 안에서 분류
- `hooks.Stop`: 응답이 끝나면 호출. 생각 중이던 시간이 5초 이상이면 노출 1회

이미 다른 `statusLine`이 있으면 덮어쓰지 않고 경고한 뒤 끝난다. 바꿀 때만 `install --force`. 쓰기 전에 `settings.json.jamkkan.bak` 백업을 만든다. 다른 훅과 다른 설정 키는 유지한다.

테스트는 `HOME`을 임시 폴더로 두고 돌린다. 실제 `~/.claude`는 건드리지 않는다.

## 시연

```bash
node bin/jamkkan.js demo
```

가짜 프롬프트를 제출하고, 3초 동안 상태 표시줄을 반복 출력한 뒤 종료 훅을 호출한다. 3초는 노출 인정(5초)보다 짧아서 포인트는 없다. 원문 문장은 상태 파일에 남지 않는다.

상태 표시줄 예:

```text
[광고] 부산 IT기업 A(예시) · 부산 센텀 프론트엔드 개발자 채용 → jamkkan open · 오늘 0P
```

광고 제목과 `jamkkan open`은 OSC 8 링크로 클릭할 수 있다. 색은 ANSI. Claude Code는 이 출력의 첫 줄을 상태 표시줄에 그린다.

생각하는 중이 아니면 `잠깐 · 오늘 NP`.

## 다른 명령

```bash
node bin/jamkkan.js balance
node bin/jamkkan.js open
node bin/jamkkan.js flush
node bin/jamkkan.js prefs
node bin/jamkkan.js prefs --floor 5 --server http://localhost:47800 --max-per-hour 20
node bin/jamkkan.js prefs --block travel --unblock travel
```

`open`은 지금 골라 둔 광고 주소를 열고 클릭 포인트를 계산한다. 테스트나 브라우저를 열기 싫으면 `JAMKKAN_NO_OPEN=1`을 둔다. 주소는 `http`/`https`만 연다.

## 로컬 파일

모두 `~/.jamkkan/`.

| 파일 | 내용 |
| --- | --- |
| `config.json` | `server`, `floor`, `blocked`, `maxPerHour`, 무작위 `anonId` |
| `state.json` | `thinking`, `category`, `since`, `projectLang`, 현재 광고. 프롬프트 없음 |
| `queue.jsonl` | 서버가 받지 못한 노출·클릭. 필드: `anonId`, `campaignId`, `surface`, `kind`, `ts`, `nonce` |
| `ledger.json` | 오늘·누적 포인트, 최근 노출 기록 |
| `ads.cache.json` | 서버에서 받은 광고 목록 캐시 |

포인트: 노출은 `cpmKrw / 1000`의 60%, 클릭은 `cpcKrw`의 60%. 하루 상한 300P. 작업 폴더의 `package.json`, `requirements.txt`, `Cargo.toml` 같은 **파일 이름**으로 언어만 추정한다. `package.json`에서는 의존성 이름 중 분류에 쓰는 것만 메모리에서 보고 버린다. 대화 기록 파일(`transcript_path`)은 읽지 않는다.

서버로 가는 것은 위 큐 필드뿐이다. 카테고리와 프롬프트는 나가지 않는다. 광고 목록을 받지 못하면 `shared/ads.sample.json`을 쓴다.

## 테스트

```bash
cd cli
node --test
```

확인 항목: 분류 연동과 원문 미저장, `install` 병합(임시 `HOME`, 기존 `statusLine` 보호, `--force`, 제거), 상태 표시줄 한 줄·ANSI·OSC 8, 서버 다운 시 큐와 하루 상한, 큐 재전송.
