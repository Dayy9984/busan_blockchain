# 피칭 대본 → Fish Audio 음성 (키는 ~/.config/jamkkan/fish.env, 저장소에 넣지 않음)
import re, json, os, subprocess, sys
env = dict(l.strip().split('=', 1) for l in open(os.path.expanduser('~/.config/jamkkan/fish.env')) if '=' in l)
src, outdir = sys.argv[1], sys.argv[2]
os.makedirs(outdir, exist_ok=True)
lines = [l for l in open(src) if re.match(r'^\d+\.', l)]
for i, l in enumerate(lines, 1):
    text = ' '.join(re.findall(r'"([^"]+)"', l))
    body = json.dumps({"text": text, "format": "mp3", "reference_id": env['FISH_VOICE_ID']}, ensure_ascii=False)
    out = f'{outdir}/{i:02d}.mp3'
    r = subprocess.run(['curl', '-sS', '-X', 'POST', 'https://api.fish.audio/v1/tts', '-H', 'Authorization: Bearer ' + env['FISH_API_KEY'],
                        '-H', 'Content-Type: application/json', '-H', 'model: ' + env['FISH_MODEL'], '-d', body, '--fail', '-o', out, '-w', '%{http_code}'],
                       capture_output=True, text=True)
    dur = re.search(r'estimated duration: ([\d.]+)', subprocess.run(['afinfo', out], capture_output=True, text=True).stdout)
    print(i, r.stdout, r.stderr[:120], dur.group(1) if dur else '?')
