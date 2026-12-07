import { useEffect, useState } from 'react'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import topics from '../../../shared/taxonomy.json'
import { prefsMessage, type PanelOutbound, type PanelState, type Prefs, type Topic } from '@/model'

const names = topics as Topic[]

export function SettingsTab({ state, send }: { state: PanelState; send: (msg: PanelOutbound) => void }) {
  const [draft, setDraft] = useState<Prefs>(state.prefs)
  const [serverFocused, setServerFocused] = useState(false)

  useEffect(() => {
    setDraft((prev) => ({
      ...state.prefs,
      serverUrl: serverFocused ? prev.serverUrl : state.prefs.serverUrl,
    }))
  }, [state.prefs, serverFocused])

  const commit = (next: Prefs) => {
    setDraft(next)
    send(prefsMessage(next))
  }

  return (
    <div className="flex flex-col gap-4 pb-8">
      <div>
        <RangeSlider
          label="최저 단가"
          min={0}
          max={30}
          step={1}
          size="md"
          color="#2E58BD"
          value={draft.floorKrwPerView}
          onChange={(value) => commit({ ...draft, floorKrwPerView: value })}
        />
        <p className="mt-1 text-sm text-neutral-700">노출 1회 {draft.floorKrwPerView}원</p>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold">차단 주제</p>
        {names.map((item) => (
          <Checkbox
            key={item.code}
            size="sm"
            label={item.name}
            checked={draft.blockedCategories.includes(item.code)}
            onChange={(checked) => {
              const blockedCategories = checked
                ? [...draft.blockedCategories, item.code]
                : draft.blockedCategories.filter((code) => code !== item.code)
              commit({ ...draft, blockedCategories })
            }}
          />
        ))}
      </div>

      <Switch
        label="데모 모드"
        description="서버 없이 샘플 광고로 동작합니다."
        checked={draft.demoMode}
        onChange={(checked) => commit({ ...draft, demoMode: checked })}
      />

      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold" id="server-label">
          서버 주소
        </p>
        <GlassInput
          aria-labelledby="server-label"
          value={draft.serverUrl}
          onValueChange={(value) => commit({ ...draft, serverUrl: value ?? '' })}
          placeholder="http://localhost:47800"
          clearLabel="주소 지우기"
          size="md"
          className="w-full"
          spellCheck={false}
          autoCapitalize="off"
          onFocus={() => setServerFocused(true)}
          onBlur={() => setServerFocused(false)}
        />
        <p className="text-xs leading-relaxed text-neutral-600">광고 목록만 받아 옵니다. 대화 내용은 보내지 않습니다.</p>
      </div>
    </div>
  )
}
