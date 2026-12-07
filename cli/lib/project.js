// 작업 폴더 표식 파일 이름으로만 언어를 추정한다. 파일 내용은 의존성 이름만 잠깐 보고 버린다.
import fs from 'node:fs';
import path from 'node:path';

const MARKERS = [
  ['package.json', 'node'],
  ['requirements.txt', 'python'],
  ['pyproject.toml', 'python'],
  ['Cargo.toml', 'rust'],
  ['go.mod', 'go'],
  ['Package.swift', 'swift'],
  ['pubspec.yaml', 'flutter'],
  ['pom.xml', 'java'],
  ['build.gradle', 'java'],
  ['build.gradle.kts', 'kotlin'],
];

// 분류 키워드로 이미 있는 패키지 이름만. 나머지 이름은 버리므로 전송·저장되지 않는다.
const PKG_WORDS = {
  react: 'react',
  'react-dom': 'react',
  next: 'next.js',
  vue: 'vue',
  svelte: 'svelte',
  tailwindcss: 'tailwind',
  express: 'express',
  fastify: 'api',
  '@nestjs/core': 'api',
  typescript: 'typescript',
};

const LANG_WORDS = {
  rust: 'rust',
  swift: 'swift',
  kotlin: 'kotlin',
  flutter: 'flutter',
};

function exists(dir, name) {
  try {
    return fs.statSync(path.join(dir, name)).isFile();
  } catch {
    return false;
  }
}

function dependencyWords(dir) {
  const file = path.join(dir, 'package.json');
  if (!exists(dir, 'package.json')) return [];
  try {
    const raw = fs.readFileSync(file, 'utf8');
    if (raw.length > 262144) return [];
    const pkg = JSON.parse(raw);
    const names = [
      ...Object.keys(pkg.dependencies || {}),
      ...Object.keys(pkg.devDependencies || {}),
    ];
    const words = [];
    for (const name of names) {
      const hit = PKG_WORDS[String(name).toLowerCase()];
      if (hit) words.push(hit);
    }
    return [...new Set(words)];
  } catch {
    return [];
  }
}

export function projectHint(dir) {
  if (!dir || typeof dir !== 'string') return { langs: [], words: [] };
  const langs = [];
  for (const [file, lang] of MARKERS) {
    if (exists(dir, file) && !langs.includes(lang)) langs.push(lang);
  }
  const words = [...dependencyWords(dir)];
  for (const lang of langs) {
    if (LANG_WORDS[lang] && !words.includes(LANG_WORDS[lang])) words.push(LANG_WORDS[lang]);
  }
  return { langs, words };
}
