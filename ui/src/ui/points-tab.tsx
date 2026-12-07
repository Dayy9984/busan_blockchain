import { useState } from 'react'
import { GlassCard, GlassSlideToConfirm } from '@/components/liquid-glass'
import { REDEEM_AT, type PanelState } from '@/model'
import { CountUp } from '@/ui/count-up'
import { WalletPanel } from '@/ui/wallet-panel'

export function PointsTab({ state }: { state: PanelState }) {
  const [hint, setHint] = useState<string | null>(null)
  const left = Math.max(0, Math.round((REDEEM_AT - state.totalPoints) * 100) / 100)

  return (
    <div className="flex flex-col gap-3 pb-6">
      <GlassCard className="w-full p-4 text-neutral-900">
        <p className="text-xs text-neutral-500">오늘</p>
        <p className="text-3xl font-semibold">
          <CountUp value={state.todayPoints} />
          <span className="ml-1 text-base font-medium">P</span>
        </p>
      </GlassCard>
      <GlassCard className="w-full p-4 text-neutral-900">
        <p className="text-xs text-neutral-500">누적</p>
        <p className="text-3xl font-semibold">
          <CountUp value={state.totalPoints} />
          <span className="ml-1 text-base font-medium">P</span>
        </p>
        <p className="mt-2 text-sm text-neutral-700">
          교환까지 남은 포인트 {left.toLocaleString('ko-KR')}P · 5,000P부터
        </p>
      </GlassCard>
      <WalletPanel state={state} />
      <GlassSlideToConfirm
        pendingLabel="확인 중"
        successLabel="안내"
        resetAfter={1600}
        onConfirm={() => {
          setHint('교환은 준비 중입니다. 5,000P부터 신청할 수 있습니다.')
          return Promise.resolve()
        }}
      >
        교환 신청
      </GlassSlideToConfirm>
      {hint ? <p className="text-sm leading-relaxed text-neutral-700">{hint}</p> : null}
      <p className="text-xs leading-relaxed text-neutral-600">1P는 1원입니다. 광고비의 60%가 포인트로 쌓입니다. 하루 상한 {state.dailyCap}P.</p>
    </div>
  )
}
