너는 부산 블록체인 해커톤 제출용 MVP를 만드는 작업자다. 먼저 /Users/qts/solana_hakbin/SPEC.md 전체와 shared/ 폴더(이미 완성됨, 수정 금지)를 읽어라.
규칙:
- 네 담당 폴더만 수정한다. 다른 폴더(특히 shared/, 다른 작업자 폴더)는 읽기만 한다.
- 프롬프트 원문은 절대 기기 밖으로 보내거나 디스크에 저장하지 않는다.
- 사용자에게 보이는 문구는 한국어.
- 비용이 드는 외부 API 호출 금지. 솔라나는 devnet만.
- 끝나면 담당 폴더에 README.md(설치·실행·데모 방법)와 동작 확인 스크립트/테스트를 두고, 실제로 실행해서 통과를 확인한 뒤 마지막에 무엇을 만들었고 무엇이 검증됐는지 짧게 보고한다.
- git commit 하지 않는다.
담당: ui/ 와 extension/src/ (그리고 extension/manifest.json 필요시). server/·solana/ 는 다른 작업자가 고치니 읽기만.
목표: 사이드 패널 '포인트' 탭에 개인 지갑과 솔라나 청구를 넣는다. 테스트넷은 로컬 검증기(RPC http://127.0.0.1:18899)이고 SOL 입금 없이 airdrop 으로 수수료를 낸다.
- 지갑: 처음엔 "지갑 만들기"(ed25519 키, @solana/web3.js Keypair) 또는 "비밀키 가져오기". chrome.storage.local 에 저장하고 화면에 "테스트넷 전용 지갑, 실제 자산 넣지 말 것" 경고. 주소 표시·복사, SOL 잔액, "테스트 SOL 받기"(RPC requestAirdrop, 로컬/테스트넷일 때만).
- 청구: "포인트 청구 서명" 버튼 → 서버 POST /claim-tx {anonId, wallet} 로 서명 안 된 거래(base64) 받기 → 지갑으로 서명 → RPC 전송 → 확인 → 서명값과 탐색기 링크(https://explorer.solana.com/tx/<sig>?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899) 표시. 서버 GET /proof/:anonId 로 청구 가능 포인트·구간 표시. 서버/검증기 없으면 친절한 안내.
- anonId 는 background 가 갖고 있으니 패널 상태 메시지에 포함시키거나 요청 메시지로 받는다(extension/src/protocol.js 갱신, 테스트 갱신). 대화 원문 관련 규칙은 그대로.
- 설정 탭에 RPC 주소 입력(기본 http://127.0.0.1:18899).
- Liquid Glass 컴포넌트를 그대로 쓰고(GlassCard, GlassButton, GlassActionButton 등), 새 컴포넌트를 다시 구현하지 말 것. 의존성은 정확한 버전 고정, 가능하면 배포 7일 지난 버전.
- 빌드 후 ui/dist 를 extension/ui 로 복사(rm -rf extension/ui && cp -R ui/dist extension/ui && rm -rf extension/ui/img). manifest host_permissions 에 http://127.0.0.1/* 있는지 확인.
- 검증: ui pnpm test, extension node scripts/verify.mjs 통과. 서버 없이도 화면이 깨지지 않는지 vite preview 헤드리스 스크린샷(ui/screens/wallet.png).
