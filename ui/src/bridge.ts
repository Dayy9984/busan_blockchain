import { createFakeBridge } from '@/bridge-fake'
import { isPanelState, type PanelOutbound, type PanelState } from '@/model'

type Port = {
  postMessage: (msg: PanelOutbound) => void
  disconnect: () => void
  onMessage: { addListener: (fn: (msg: unknown) => void) => void }
  onDisconnect: { addListener: (fn: () => void) => void }
}

type ChromeRuntime = {
  id?: string
  connect?: (info: { name: string }) => Port
  sendMessage?: (msg: PanelOutbound) => void
  onMessage?: {
    addListener: (fn: (msg: unknown) => void) => void
    removeListener: (fn: (msg: unknown) => void) => void
  }
}

type ChromeLike = { runtime?: ChromeRuntime }

export type Bridge = {
  send: (msg: PanelOutbound) => void
  dispose: () => void
}

function readChrome(): ChromeRuntime | null {
  const chrome = (globalThis as { chrome?: ChromeLike }).chrome
  const runtime = chrome?.runtime
  if (!runtime?.id || typeof runtime.sendMessage !== 'function' || !runtime.onMessage) return null
  return runtime
}

function createChromeBridge(runtime: ChromeRuntime, onState: (state: PanelState) => void): Bridge {
  let port: Port | null = null
  let dead = false

  const onRuntime = (msg: unknown) => {
    if (isPanelState(msg)) onState(msg)
  }
  runtime.onMessage?.addListener(onRuntime)

  const onPort = (msg: unknown) => {
    if (isPanelState(msg)) onState(msg)
  }

  const attach = () => {
    if (dead || typeof runtime.connect !== 'function') return
    try {
      const next = runtime.connect({ name: 'jamkkan' })
      port = next
      next.onMessage.addListener(onPort)
      next.onDisconnect.addListener(() => {
        if (port !== next) return
        port = null
        if (!dead) setTimeout(attach, 400)
      })
    } catch {
      port = null
    }
  }
  attach()

  return {
    send(msg) {
      try {
        port?.postMessage(msg)
      } catch {
        port = null
      }
      try {
        runtime.sendMessage?.(msg)
      } catch {
        // 서비스 워커가 아직 없으면 다음 전송에서 다시 시도한다.
      }
    },
    dispose() {
      dead = true
      runtime.onMessage?.removeListener(onRuntime)
      try {
        port?.disconnect()
      } catch {
        // 이미 끊긴 포트.
      }
      port = null
    },
  }
}

export function createBridge(onState: (state: PanelState) => void): Bridge {
  const runtime = readChrome()
  if (!runtime) return createFakeBridge(onState)
  return createChromeBridge(runtime, onState)
}
