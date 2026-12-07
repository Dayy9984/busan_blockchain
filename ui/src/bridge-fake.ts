import ads from '../../shared/ads.sample.json'
import topics from '../../shared/taxonomy.json'
import { reduceFake, seedModel, tickFake, type AdCard, type PanelOutbound, type PanelState, type Topic } from '@/model'

const catalog = ads as AdCard[]
const names = topics as Topic[]

export function createFakeBridge(onState: (state: PanelState) => void) {
  let model = seedModel({ ads: catalog, topics: names, now: Date.now() })
  const emit = () => onState(model.state)
  emit()
  const timer = setInterval(() => {
    const next = tickFake(model, Date.now())
    if (next === model) return
    model = next
    emit()
  }, 200)
  return {
    send(msg: PanelOutbound) {
      const next = reduceFake(model, msg, { ads: catalog, topics: names, now: Date.now() })
      if (next === model) return
      model = next
      emit()
    },
    dispose() {
      clearInterval(timer)
    },
  }
}
