import { useState } from 'react'
import { GlassTabs } from '@/components/liquid-glass'
import type { PanelOutbound, PanelState } from '@/model'
import { useJamkkan } from '@/use-jamkkan'
import { ConsentView } from '@/ui/consent'
import { NowTab } from '@/ui/now-tab'
import { PointsTab } from '@/ui/points-tab'
import { Loading, Scene } from '@/ui/scene'
import { SettingsTab } from '@/ui/settings-tab'

type Tab = 'now' | 'points' | 'settings'

function tabFromLocation(): Tab {
  if (typeof window === 'undefined') return 'now'
  const query = new URLSearchParams(window.location.search).get('tab') || ''
  const hash = window.location.hash.replace(/^#/, '')
  const raw = query || hash
  if (raw === 'now' || raw === 'points' || raw === 'settings') return raw
  return 'now'
}

function Panel({ state, send }: { state: PanelState; send: (msg: PanelOutbound) => void }) {
  const [tab, setTab] = useState<Tab>(tabFromLocation)
  if (!state.consented) {
    return (
      <Scene>
        <ConsentView send={send} />
      </Scene>
    )
  }
  return (
    <Scene>
      <header className="flex items-end justify-between">
        <h1 className="text-lg font-semibold tracking-tight">잠깐</h1>
        <p className="text-xs text-neutral-600">오늘 {state.todayPoints}P</p>
      </header>
      <GlassTabs
        aria-label="화면"
        size="lg"
        value={tab}
        onValueChange={setTab}
        className="w-full justify-center"
        options={[
          { value: 'now', label: '지금' },
          { value: 'points', label: '포인트' },
          { value: 'settings', label: '설정' },
        ]}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'now' ? <NowTab state={state} send={send} /> : null}
        {tab === 'points' ? <PointsTab state={state} /> : null}
        {tab === 'settings' ? <SettingsTab state={state} send={send} /> : null}
      </div>
    </Scene>
  )
}

export function SidePanelApp() {
  const { state, send } = useJamkkan()
  if (!state) return <Loading />
  return <Panel state={state} send={send} />
}

export function OptionsApp() {
  const { state, send } = useJamkkan()
  if (!state) return <Loading />
  return (
    <Scene>
      <header>
        <h1 className="text-lg font-semibold">설정</h1>
        <p className="mt-1 text-sm text-neutral-700">최저 단가, 차단 주제, 데모 모드, 서버 주소, 테스트넷 RPC</p>
      </header>
      <SettingsTab state={state} send={send} />
    </Scene>
  )
}

export function OnboardingApp() {
  const { state, send } = useJamkkan()
  const [done, setDone] = useState(false)
  if (!state) return <Loading />
  return (
    <Scene>
      <ConsentView
        send={(msg) => {
          send(msg)
          if (msg.type === 'CONSENT' && msg.accepted) setDone(true)
        }}
      />
      {done ? <p className="text-sm text-neutral-700">동의가 저장되었습니다. 사이드 패널에서 이어서 볼 수 있습니다.</p> : null}
    </Scene>
  )
}
