import { spawn } from 'node:child_process'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const uiRoot = fileURLToPath(new URL('..', import.meta.url))
const chromeBin = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const previewPort = 4173
const debugPort = 9333
const width = 400
const height = 1000

const children = []

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: uiRoot, stdio: 'inherit' })
    child.on('error', reject)
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} 종료 코드 ${code}`))))
  })
}

function waitForPort(port, timeoutMs) {
  const start = Date.now()
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect(port, '127.0.0.1', () => {
        socket.end()
        resolve()
      })
      socket.on('error', () => {
        socket.destroy()
        if (Date.now() - start > timeoutMs) reject(new Error(`127.0.0.1:${port} 응답 없음`))
        else setTimeout(attempt, 150)
      })
    }
    attempt()
  })
}

function stopAll() {
  for (const child of children) {
    try {
      child.kill('SIGTERM')
    } catch {
      // 이미 끝난 프로세스.
    }
  }
}

async function assertDist() {
  const pages = ['sidepanel.html', 'options.html', 'onboarding.html']
  for (const name of pages) {
    const html = await readFile(path.join(uiRoot, 'dist', name), 'utf8')
    const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)]
    if (scripts.length === 0) throw new Error(`${name} 에 스크립트가 없습니다.`)
    for (const match of scripts) {
      const attrs = match[1]
      const src = attrs.match(/\ssrc=["']([^"']+)["']/)
      if (!src) throw new Error(`${name} 에 인라인 스크립트가 있습니다.`)
      if (!src[1].startsWith('./')) throw new Error(`${name} 스크립트가 상대 경로가 아닙니다: ${src[1]}`)
    }
    if (/<script\b[^>]*\ssrc=["']https?:/i.test(html)) throw new Error(`${name} 가 외부 스크립트를 불러옵니다.`)
  }
  const files = await readdir(path.join(uiRoot, 'dist', 'assets'))
  for (const file of files) {
    if (!file.endsWith('.js')) continue
    const js = await readFile(path.join(uiRoot, 'dist', 'assets', file), 'utf8')
    if (/\beval\s*\(/.test(js) || /new\s+Function\s*\(/.test(js)) {
      throw new Error(`${file} 에 eval 또는 new Function 이 있습니다.`)
    }
  }
}

class Cdp {
  constructor(ws) {
    this.ws = ws
    this.next = 0
    this.pending = new Map()
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data)
      if (!msg.id || !this.pending.has(msg.id)) return
      const { resolve, reject } = this.pending.get(msg.id)
      this.pending.delete(msg.id)
      if (msg.error) reject(new Error(`${msg.error.message || 'cdp'} ${JSON.stringify(msg.error)}`))
      else resolve(msg.result)
    })
  }

  send(method, params = {}, sessionId) {
    const id = ++this.next
    const payload = { id, method, params }
    if (sessionId) payload.sessionId = sessionId
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify(payload))
    })
  }
}

function openSocket(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    const timer = setTimeout(() => reject(new Error('디버그 소켓 연결 시간 초과')), 8000)
    ws.addEventListener('open', () => {
      clearTimeout(timer)
      resolve(ws)
    })
    ws.addEventListener('error', () => {
      clearTimeout(timer)
      reject(new Error('디버그 소켓 오류'))
    })
  })
}

const WEBGL_BLOCK = `(() => {
  const orig = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') return null
    return orig.call(this, type, attrs)
  }
})()`

async function pageText(cdp, sessionId) {
  const result = await cdp.send(
    'Runtime.evaluate',
    { expression: 'document.body ? document.body.innerText : ""', returnByValue: true },
    sessionId,
  )
  return result.result?.value || ''
}

async function waitText(cdp, sessionId, needle) {
  const start = Date.now()
  let last = ''
  while (Date.now() - start < 15000) {
    last = await pageText(cdp, sessionId)
    if (last.includes(needle)) return last
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error(`"${needle}" 를 찾지 못했습니다. 본문: ${last.slice(0, 240)}`)
}

async function shoot(cdp, url, file, needle, blockWebgl, options = {}) {
  const created = await cdp.send('Target.createTarget', { url: 'about:blank' })
  const attached = await cdp.send('Target.attachToTarget', { targetId: created.targetId, flatten: true })
  const sessionId = attached.sessionId
  await cdp.send('Page.enable', {}, sessionId)
  await cdp.send(
    'Emulation.setDeviceMetricsOverride',
    { width, height: options.height || height, deviceScaleFactor: 1, mobile: false },
    sessionId,
  )
  if (blockWebgl) {
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: WEBGL_BLOCK }, sessionId)
  }
  await cdp.send('Page.navigate', { url }, sessionId)
  let text = await waitText(cdp, sessionId, needle)
  for (const extra of options.needles || []) text = await waitText(cdp, sessionId, extra)
  if (/TypeError|Application error|Cannot read properties/.test(text)) {
    throw new Error(`화면 오류: ${text.slice(0, 240)}`)
  }
  if (options.prepare) {
    await cdp.send('Runtime.evaluate', { expression: options.prepare, returnByValue: true }, sessionId)
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  const probe = await cdp.send(
    'Runtime.evaluate',
    {
      expression: `(() => {
        const canvas = document.createElement('canvas')
        const button = [...document.querySelectorAll('button')].find((node) => (node.innerText || '').includes('열기'))
        const scene = document.querySelector('.scene')
        const sceneBg = scene ? getComputedStyle(scene).backgroundImage : ''
        return {
          webgl2Null: canvas.getContext('webgl2') === null,
          hasOpen: document.body.innerText.includes('열기'),
          hasNow: document.body.innerText.includes('지금'),
          sceneGradient: sceneBg.includes('gradient'),
          buttonHeight: button ? button.getBoundingClientRect().height : 0,
        }
      })()`,
      returnByValue: true,
    },
    sessionId,
  )
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId)
  await writeFile(file, Buffer.from(shot.data, 'base64'))
  await cdp.send('Target.closeTarget', { targetId: created.targetId })
  return { text, probe: probe.result?.value, bytes: Buffer.from(shot.data, 'base64').length }
}

async function main() {
  await run(process.execPath, ['--experimental-strip-types', '--test', 'src/messages.test.ts', 'src/reducer.test.ts', 'src/wallet.test.ts', 'src/wallet-solana.test.ts'])
  await assertDist()

  const preview = spawn(
    process.execPath,
    [path.join(uiRoot, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(previewPort), '--strictPort'],
    { cwd: uiRoot, stdio: 'inherit' },
  )
  children.push(preview)
  await waitForPort(previewPort, 15000)

  const userData = path.join('/tmp', `jamkkan-ui-chrome-${process.pid}`)
  const chrome = spawn(
    chromeBin,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userData}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--hide-scrollbars',
      `--window-size=${width},${height}`,
      '--force-device-scale-factor=1',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  children.push(chrome)
  await waitForPort(debugPort, 15000)

  const version = await fetch(`http://127.0.0.1:${debugPort}/json/version`).then((res) => res.json())
  const ws = await openSocket(version.webSocketDebuggerUrl)
  const cdp = new Cdp(ws)
  const screenDir = path.join(uiRoot, 'screens')
  await mkdir(screenDir, { recursive: true })
  const base = `http://127.0.0.1:${previewPort}`

  const side = await shoot(cdp, `${base}/sidepanel.html`, path.join(screenDir, 'sidepanel.png'), '열기', false)
  const fallback = await shoot(cdp, `${base}/sidepanel.html`, path.join(screenDir, 'sidepanel-nowebgl.png'), '열기', true)
  const options = await shoot(cdp, `${base}/options.html`, path.join(screenDir, 'options.png'), '최저 단가', false)
  const onboarding = await shoot(cdp, `${base}/onboarding.html`, path.join(screenDir, 'onboarding.png'), '동의하고 시작', false)
  const wallet = await shoot(
    cdp,
    `${base}/sidepanel.html?tab=points`,
    path.join(screenDir, 'wallet.png'),
    '지갑 만들기',
    false,
    {
      height: 1100,
      needles: ['포인트 청구 서명', '테스트넷 전용'],
      prepare: `document.querySelector('[data-screen="wallet"]')?.scrollIntoView({block:'start'})`,
    },
  )

  if (!fallback.probe?.webgl2Null) throw new Error('WebGL2 를 막았는데 getContext("webgl2") 가 null 이 아닙니다.')
  if (!fallback.probe.hasNow || !fallback.probe.hasOpen) throw new Error('WebGL2 가 없을 때 지금/열기 문구가 없습니다.')
  if (!side.probe?.sceneGradient) throw new Error('사이드 패널 배경 그라디언트가 없습니다.')
  for (const [name, shot] of [
    ['sidepanel', side],
    ['sidepanel-nowebgl', fallback],
    ['options', options],
    ['onboarding', onboarding],
    ['wallet', wallet],
  ]) {
    if (shot.bytes < 8000) throw new Error(`${name} 스크린샷이 너무 작습니다.`)
  }
  if (!onboarding.text.includes('수집하지 않는 것')) throw new Error('동의 화면의 수집 제외 문구가 없습니다.')
  if (!options.text.includes('데모 모드')) throw new Error('설정 화면의 데모 모드가 없습니다.')

  console.log(JSON.stringify({
    sidepanelWebgl2Null: side.probe.webgl2Null,
    fallbackWebgl2Null: fallback.probe.webgl2Null,
    fallbackHasNow: fallback.probe.hasNow,
    fallbackHasOpen: fallback.probe.hasOpen,
    openButtonHeight: side.probe.buttonHeight,
  }))
  ws.close()
}

try {
  await main()
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  stopAll()
}
