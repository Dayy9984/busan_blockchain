이미지 생성 도구로 광고 배너 이미지를 만든다. /Users/qts/solana_hakbin/shared/ads.sample.json 을 읽고, id가 c_signal_bad 인 것만 빼고 광고마다 하나씩 만든다.
- 크기 1200x628 가로 배너 느낌. 광고주·제목 분위기에 맞는 사진/일러스트. 이미지 안에 글자는 넣지 말 것(한글 깨짐 방지). 실제 회사 로고·상표 금지.
- 부산 관련 광고(부산 IT기업, 부산 관광, 부산시 청년정책, 부산 블록체인 허브)는 부산 풍경(광안대교, 해운대, 센텀시티, 문현 BIFC 같은 느낌)을 배경으로.
- 저장: /Users/qts/solana_hakbin/shared/img/<id>.png
- 다 만든 뒤 sips로 각 파일을 폭 800px JPEG(품질 80)로 변환해 /Users/qts/solana_hakbin/shared/img/<id>.jpg 로 저장하고 png는 지운다.
- 다른 파일은 수정하지 마라. 끝나면 만든 파일 목록만 보고.
