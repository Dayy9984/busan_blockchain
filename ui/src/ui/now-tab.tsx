import { useState } from 'react'
import { GlassBadge, GlassButton, GlassCard } from '@/components/liquid-glass'
import {
  GlassPopover,
  GlassPopoverClose,
  GlassPopoverContent,
  GlassPopoverDescription,
  GlassPopoverTitle,
  GlassPopoverTrigger,
} from '@/components/liquid-glass/glass-popover'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import topics from '../../../shared/taxonomy.json'
import { openAd, simStart, simStop, type PanelOutbound, type PanelState, type Topic } from '@/model'
import { HoldMeter } from '@/ui/hold-meter'

const names = topics as Topic[]

export function NowTab({ state, send }: { state: PanelState; send: (msg: PanelOutbound) => void }) {
  const thinking = state.status === 'thinking'
  const [topic, setTopic] = useState(state.category || 'dev.frontend')
  const topicName = state.categoryName || '일반'

  return (
    <div className="flex flex-col gap-3 pb-4">
      <p className="flex items-center gap-2 text-sm font-medium" role="status">
        <span className={thinking ? 'status-dot on' : 'status-dot'} />
        {thinking ? 'AI 생각 중' : '대기'}
      </p>

      <div className="relative h-8">
        <GlassBadge className="absolute top-0 left-0">{topicName}</GlassBadge>
      </div>

      <GlassCard className="w-full p-4 text-neutral-900">
        {state.ad ? (
          <div className="flex flex-col gap-2">
            {state.ad.image ? (
              <img src={state.ad.image} alt="" className="-mx-1 -mt-1 aspect-[1200/628] w-[calc(100%+0.5rem)] rounded-xl object-cover" />
            ) : null}
            <p className="text-xs font-medium text-neutral-500">{state.ad.advertiser}</p>
            <h2 className="text-base font-semibold leading-snug">{state.ad.title}</h2>
            <p className="text-sm leading-relaxed text-neutral-700">{state.ad.body}</p>
            <div className="pt-1">
              <GlassButton size="md" onClick={() => send(openAd())}>
                열기
              </GlassButton>
            </div>
          </div>
        ) : (
          <p className="text-sm leading-relaxed">조건에 맞는 광고가 없습니다. AI가 답을 만드는 동안 여기에 표시됩니다.</p>
        )}
      </GlassCard>

      <HoldMeter state={state} />

      <GlassPopover>
        <GlassPopoverTrigger>왜 이 광고?</GlassPopoverTrigger>
        <GlassPopoverContent over="edge" side="top">
          <GlassPopoverTitle>왜 이 광고?</GlassPopoverTitle>
          <GlassPopoverDescription>{topicName}</GlassPopoverDescription>
          <p className="px-1 text-sm leading-relaxed">기기 안에서 판단했고 대화 내용은 전송되지 않음</p>
          <GlassPopoverClose>닫기</GlassPopoverClose>
        </GlassPopoverContent>
      </GlassPopover>

      {state.notice ? <p className="text-sm text-neutral-700">{state.notice}</p> : null}

      {state.demoMode || state.sim ? (
        <div className="flex flex-col gap-3 pt-1">
          <GlassSelect
            label="생성 중 시뮬레이션"
            placeholder="주제"
            value={topic}
            onValueChange={(value) => {
              if (value) setTopic(value)
            }}
            options={names.map((item) => ({ value: item.code, label: item.name }))}
            className="w-full"
          />
          <GlassButton
            size="lg"
            disabled={!topic}
            onClick={() => send(state.sim ? simStop() : simStart(topic))}
          >
            {state.sim ? '시뮬레이션 중지' : '실행'}
          </GlassButton>
        </div>
      ) : (
        <p className="text-xs leading-relaxed text-neutral-600">데모 모드는 설정에서 켤 수 있습니다.</p>
      )}
    </div>
  )
}
