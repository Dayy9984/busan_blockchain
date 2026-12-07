담당: cli/ (Node 22, 외부 의존성 없이).
SPEC.md의 "CLI" 절을 구현하라. 패키지 이름 jamkkan, bin: jamkkan.
- shared/는 상대 경로 import(../shared/...)로 사용.
- jamkkan install / uninstall: ~/.claude/settings.json을 안전하게 병합(백업 settings.json.jamkkan.bak 생성, 기존 statusLine이 있으면 덮지 말고 경고 후 --force 필요). 테스트에서는 HOME을 임시 폴더로 바꿔 실제 사용자 설정을 건드리지 않는다. 실제 사용자 ~/.claude는 절대 수정하지 말 것.
- Claude Code statusLine 명령은 stdin으로 세션 JSON을 받고 첫 줄을 출력한다. hooks UserPromptSubmit은 stdin JSON에 prompt 필드가 있다. Stop 훅은 응답 종료 시 호출된다. (Claude Code 문서를 웹 검색으로 확인해서 정확한 형식에 맞춰라.)
- statusline 출력은 ANSI 색 + OSC 8 하이퍼링크로 광고 링크를 클릭 가능하게.
- 상태 파일 ~/.jamkkan/state.json, 큐 ~/.jamkkan/queue.jsonl, 설정 ~/.jamkkan/config.json(server, floor, blocked, anonId 무작위 생성).
- 서버(localhost:8787)가 없어도 동작(로컬 포인트 계산, 큐 적재).
- jamkkan demo: 터미널에서 가짜 프롬프트 흐름(prompt-submit → 3초 대기하며 statusline 출력 반복 → stop)을 보여주는 시연 명령.
- 테스트: node --test 로 classify 연동, install 병합(임시 HOME), statusline 출력, 큐 동작.
