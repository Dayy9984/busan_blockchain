import { useCallback, useEffect, useRef, useState } from 'react'
import { createBridge, type Bridge } from '@/bridge'
import { heartbeat, hello, type PanelOutbound, type PanelState } from '@/model'

export function useJamkkan() {
  const [state, setState] = useState<PanelState | null>(null)
  const bridgeRef = useRef<Bridge | null>(null)

  useEffect(() => {
    const bridge = createBridge(setState)
    bridgeRef.current = bridge
    bridge.send(hello())
    const id = window.setInterval(() => bridge.send(heartbeat()), 250)
    return () => {
      window.clearInterval(id)
      bridge.dispose()
      if (bridgeRef.current === bridge) bridgeRef.current = null
    }
  }, [])

  const send = useCallback((msg: PanelOutbound) => {
    bridgeRef.current?.send(msg)
  }, [])

  return { state, send }
}
