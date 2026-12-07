import { pickAd, userPoints } from '../../shared/pickAd.js'
import { DEFAULT_RPC } from './wallet-core.ts'

export const HOLD_MS = 5000
export const DAILY_CAP = 300
export const REDEEM_AT = 5000

export type Prefs = {
  floorKrwPerView: number
  blockedCategories: string[]
  maxPerHour: number
  serverUrl: string
  rpcUrl: string
  demoMode: boolean
}

export type AdCard = {
  id: string
  advertiser: string
  title: string
  body: string
  category: string
  categories?: string[]
  cpmKrw: number
  cpcKrw?: number
  surfaces?: string[]
  blocked?: boolean
}

export type Topic = { code: string; name: string }

export type PanelState = {
  type: 'STATE'
  consented: boolean
  status: 'idle' | 'thinking'
  sim: boolean
  ad: { advertiser: string; title: string; body: string; image?: string } | null
  category: string
  categoryName: string
  shownAt: number | null
  holdMs: number
  credited: boolean
  todayPoints: number
  totalPoints: number
  dailyCap: number
  notice: string | null
  queueLength: number
  adsSource: string
  demoMode: boolean
  anonId: string
  prefs: Prefs
}

export type PanelOutbound =
  | { type: 'HELLO' }
  | { type: 'HEARTBEAT' }
  | { type: 'OPEN_AD' }
  | { type: 'SIM_STOP' }
  | { type: 'CONSENT'; accepted: boolean }
  | { type: 'SIM_START'; category: string }
  | { type: 'PREFS'; prefs: Prefs }

export type World = { ads: AdCard[]; topics: Topic[]; now: number }

export type FakeModel = { state: PanelState; offer: AdCard | null }

export function hello(): PanelOutbound {
  return { type: 'HELLO' }
}
export function heartbeat(): PanelOutbound {
  return { type: 'HEARTBEAT' }
}
export function openAd(): PanelOutbound {
  return { type: 'OPEN_AD' }
}
export function simStop(): PanelOutbound {
  return { type: 'SIM_STOP' }
}
export function consent(accepted: boolean): PanelOutbound {
  return { type: 'CONSENT', accepted }
}
export function simStart(category: string): PanelOutbound {
  return { type: 'SIM_START', category }
}
export function prefsMessage(prefs: Prefs): PanelOutbound {
  return { type: 'PREFS', prefs }
}

export function defaultPrefs(demoMode = false): Prefs {
  return {
    floorKrwPerView: 0,
    blockedCategories: [],
    maxPerHour: 30,
    serverUrl: 'http://localhost:47800',
    rpcUrl: DEFAULT_RPC,
    demoMode,
  }
}

export function nameOf(code: string, topics: Topic[]) {
  return topics.find((topic) => topic.code === code)?.name ?? '일반'
}

export function isPanelState(msg: unknown): msg is PanelState {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return false
  const row = msg as { type?: unknown }
  return row.type === 'STATE'
}

function viewOf(ad: AdCard | null) {
  if (!ad) return null
  return { advertiser: String(ad.advertiser || ''), title: String(ad.title || ''), body: String(ad.body || ''), image: (ad as { image?: string }).image ? '/' + String((ad as { image?: string }).image) : '' }
}

function choose(ads: AdCard[], category: string, prefs: Prefs, now: number) {
  const copy = ads.map((ad) => ({ ...ad }))
  return (pickAd(copy, category, prefs, [], 'web', now) as AdCard | null) ?? null
}

function roundPoints(n: number) {
  return Math.round(n * 100) / 100
}

export function seedModel(world: World, demoMode = true): FakeModel {
  const prefs = defaultPrefs(demoMode)
  const category = 'dev.frontend'
  const offer = choose(world.ads, category, prefs, world.now)
  return {
    offer,
    state: {
      type: 'STATE',
      consented: true,
      status: 'thinking',
      sim: true,
      ad: viewOf(offer),
      category,
      categoryName: nameOf(category, world.topics),
      shownAt: world.now - 2000,
      holdMs: HOLD_MS,
      credited: false,
      todayPoints: 42,
      totalPoints: 186,
      dailyCap: DAILY_CAP,
      notice: null,
      queueLength: 0,
      adsSource: 'sample',
      demoMode,
      anonId: 'preview-anon',
      prefs,
    },
  }
}

export function reduceFake(model: FakeModel, msg: PanelOutbound, world: World): FakeModel {
  if (msg.type === 'HELLO' || msg.type === 'HEARTBEAT') return model
  const state = model.state
  if (msg.type === 'CONSENT') {
    if (!msg.accepted) {
      return {
        offer: null,
        state: {
          ...state,
          consented: false,
          status: 'idle',
          sim: false,
          ad: null,
          shownAt: null,
          credited: false,
          notice: null,
        },
      }
    }
    return { ...model, state: { ...state, consented: true } }
  }
  if (msg.type === 'PREFS') {
    const nextPrefs = { ...state.prefs, ...msg.prefs, blockedCategories: [...msg.prefs.blockedCategories] }
    const offer = state.category ? choose(world.ads, state.category, nextPrefs, world.now) : model.offer
    return {
      offer: state.status === 'thinking' ? offer : model.offer,
      state: {
        ...state,
        prefs: nextPrefs,
        demoMode: nextPrefs.demoMode,
        ad: state.status === 'thinking' ? viewOf(offer) : state.ad,
        notice: state.status === 'thinking' && !offer ? '조건에 맞는 광고가 없습니다.' : state.notice,
      },
    }
  }
  if (msg.type === 'SIM_STOP') {
    return { ...model, state: { ...state, status: 'idle', sim: false, shownAt: null } }
  }
  if (msg.type === 'SIM_START') {
    const category = msg.category
    const prefs = { ...state.prefs, demoMode: true }
    const offer = choose(world.ads, category, prefs, world.now)
    return {
      offer,
      state: {
        ...state,
        consented: true,
        status: 'thinking',
        sim: true,
        category,
        categoryName: nameOf(category, world.topics),
        ad: viewOf(offer),
        shownAt: world.now,
        holdMs: HOLD_MS,
        credited: false,
        demoMode: true,
        prefs,
        adsSource: 'sample',
        notice: offer ? null : '조건에 맞는 광고가 없습니다.',
      },
    }
  }
  if (msg.type === 'OPEN_AD') {
    return {
      ...model,
      state: {
        ...state,
        notice: state.ad ? '열기 요청을 보냈습니다.' : '표시 중인 광고가 없습니다.',
      },
    }
  }
  return model
}

export function tickFake(model: FakeModel, now: number): FakeModel {
  const state = model.state
  if (state.status !== 'thinking' || state.credited || state.shownAt == null || !model.offer) return model
  if (now - state.shownAt < state.holdMs) return model
  const gain = userPoints(model.offer, 'view')
  if (state.todayPoints + gain > DAILY_CAP) {
    return {
      ...model,
      state: { ...state, credited: true, notice: '오늘 상한 300P에 도달했습니다.' },
    }
  }
  return {
    ...model,
    state: {
      ...state,
      credited: true,
      todayPoints: roundPoints(state.todayPoints + gain),
      totalPoints: roundPoints(state.totalPoints + gain),
      notice: null,
    },
  }
}
