import { GlassActionButton, GlassCard } from '@/components/liquid-glass'
import { consent, type PanelOutbound } from '@/model'

const lines = [
  '대화 내용은 기기 밖으로 나가지 않습니다.',
  '주제 분류 결과는 서버로 보내지 않습니다.',
  '이름, 계정, 방문 기록은 수집하지 않습니다.',
]

export function ConsentView({ send }: { send: (msg: PanelOutbound) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">잠깐</h1>
        <p className="mt-1 text-sm leading-relaxed text-neutral-700">
          AI가 답을 만드는 동안, 이 사이드 패널에만 광고를 보여 줍니다. 대화 화면에는 넣지 않습니다.
        </p>
      </header>
      <GlassCard className="w-full p-4 text-neutral-900">
        <p className="text-sm font-semibold">수집하지 않는 것</p>
        <ul className="mt-2 flex flex-col gap-2 text-sm leading-relaxed">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </GlassCard>
      <GlassActionButton
        material="tinted"
        className="bg-neutral-900 text-white"
        pendingLabel="시작 중"
        successLabel="시작됨"
        onAction={() => {
          send(consent(true))
        }}
      >
        동의하고 시작
      </GlassActionButton>
    </div>
  )
}
