import { useEffect, useState } from 'react'
import type { PanelState } from '@/model'

export function HoldMeter({ state }: { state: PanelState }) {
  const [now, setNow] = useState(() => Date.now())
  const running = state.status === 'thinking' && !state.credited && state.shownAt != null

  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setNow(Date.now()), 100)
    return () => window.clearInterval(id)
  }, [running])

  const hold = state.holdMs || 5000
  let ratio = 0
  let label = '5초 유지 시 포인트'
  if (state.credited) {
    ratio = 1
    label = '적립됨'
  } else if (running && state.shownAt != null) {
    ratio = Math.max(0, Math.min(1, (now - state.shownAt) / hold))
    if (ratio >= 1) label = '적립 확인 중'
  }

  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs text-neutral-600">
        <span>5초 진행</span>
        <span>{label}</span>
      </div>
      <div
        role="progressbar"
        aria-label="5초 진행"
        aria-valuemin={0}
        aria-valuemax={5}
        aria-valuenow={Math.round(ratio * 5)}
        className="h-2 overflow-hidden rounded-full bg-white/70"
      >
        <div className="h-full rounded-full bg-[#2E58BD]" style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  )
}
