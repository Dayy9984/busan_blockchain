import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { classify } from '../lib/classify.js';

const root = join(import.meta.dirname, '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

test('manifest는 MV3이고 세 사이트·사이드 패널·모듈 워커를 가리킨다', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.type, 'module');
  assert.equal(manifest.background.service_worker, 'src/background.js');
  assert.equal(manifest.side_panel.default_path, 'ui/sidepanel.html');
  assert.ok(manifest.permissions.includes('sidePanel'));
  assert.ok(manifest.permissions.includes('storage'));
  assert.ok(manifest.permissions.includes('alarms'));
  const matches = manifest.content_scripts[0].matches;
  for (const host of ['https://chatgpt.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*']) {
    assert.ok(matches.includes(host), host);
  }
  assert.equal(manifest.content_scripts[0].type, undefined);
  assert.ok(manifest.web_accessible_resources[0].resources.includes('src/content-main.js'));
  assert.deepEqual(manifest.content_scripts[0].js, ['src/content.js']);
  assert.ok(manifest.host_permissions.includes('http://localhost/*'));
  for (const rel of [
    manifest.background.service_worker,
    manifest.side_panel.default_path,
    'src/sidepanel.css',
    'src/sidepanel.js',
    'src/content.js',
    'src/detect.js',
    'scripts/sync-shared.sh',
    'lib/classify.js',
    'lib/taxonomy.js',
    'lib/pickAd.js',
    'lib/ads.sample.json',
  ]) assert.ok(existsSync(join(root, rel)), rel);
  for (const size of [16, 48, 128]) {
    const png = readFileSync(join(root, 'icons', `${size}.png`));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(manifest.icons[String(size)], `icons/${size}.png`);
  }
});

test('화면 문구·색·모서리와 복사된 분류기가 맞다', () => {
  const html = read('src/sidepanel.html');
  const css = read('src/sidepanel.css');
  const panel = read('src/sidepanel.js');
  assert.match(html, /생성 중 시뮬레이션\(주제 선택\)/);
  assert.match(html, /왜 이 광고\?/);
  assert.match(html, /기기 안에서 판단, 대화 내용은 전송되지 않음/);
  assert.match(html, /광고 수신 동의/);
  assert.match(html, /최저 단가/);
  assert.match(html, /차단 카테고리/);
  assert.match(html, /시간당 최대/);
  assert.match(html, /서버 주소/);
  assert.match(html, /데모 모드/);
  assert.match(html, /오늘/);
  assert.match(html, /누적/);
  assert.match(panel, /AI 생각 중/);
  assert.match(html, /대기/);
  assert.match(css, /#2e58bd/i);
  assert.match(css, /Pretendard/);
  assert.match(css, /#f3f4f6/i);
  const radii = [...css.matchAll(/border-radius:\s*(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(radii.length > 0);
  assert.ok(radii.every((n) => n <= 2));
  assert.equal(html.includes('src="http'), false);
  assert.equal((html.match(/<script/g) || []).length, 1);
  assert.match(html, /src="\.\/sidepanel\.js"/);
  assert.equal(classify('React 컴포넌트 tailwind로 고쳐줘').category, 'dev.frontend');
});

test('원문 전송·페이지 삽입·eval이 없다', () => {
  const content = read('src/content-main.js');
  assert.match(read('src/content.js'), /import\(chrome\.runtime\.getURL\('src\/content-main\.js'\)\)/);
  const background = read('src/background.js');
  assert.match(content, /CLASSIFIED/);
  assert.match(content, /classify\(/);
  assert.match(content, /addEventListener\('keydown',[\s\S]+?, true\)/);
  assert.match(content, /MutationObserver/);
  assert.equal(content.includes('prompt'), false);
  assert.equal(background.includes('prompt'), false);
  assert.equal(content.includes('innerHTML'), false);
  assert.equal(content.includes('appendChild'), false);
  assert.match(background, /impressionBody/);
  assert.match(background, /JSON\.stringify\(item\.body\)/);
  for (const name of readdirSync(join(root, 'src'))) {
    if (!name.endsWith('.js')) continue;
    const src = read(`src/${name}`);
    assert.equal(/\beval\s*\(/.test(src), false, name);
    assert.equal(/new Function/.test(src), false, name);
  }
});
