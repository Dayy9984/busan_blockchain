import assert from 'node:assert/strict'
import test from 'node:test'
import { consent, reduceFake, seedModel, simStart, tickFake, type AdCard, type Topic, type World } from './model.ts'

const topics: Topic[] = [
  { code: 'dev.frontend', name: '프론트엔드' },
  { code: 'travel', name: '여행' },
]

const ads: AdCard[] = [
  {
    id: 'fe',
    advertiser: '예시 기업',
    title: '프론트 채용',
    body: '부산',
    category: 'dev.frontend',
    categories: ['dev.frontend'],
    cpmKrw: 10000,
    cpcKrw: 100,
    surfaces: ['web'],
  },
  {
    id: 'trip',
    advertiser: '부산 관광(예시)',
    title: '겨울 숙박',
    body: '해운대',
    category: 'travel',
    categories: ['travel'],
    cpmKrw: 8000,
    cpcKrw: 80,
    surfaces: ['web'],
  },
]

function world(now: number): World {
  return { ads, topics, now }
}

test('가짜 상태는 생각 중 광고를 보여 준다', () => {
  const model = seedModel(world(1_000_000))
  assert.equal(model.state.type, 'STATE')
  assert.equal(model.state.status, 'thinking')
  assert.equal(model.state.ad?.title, '프론트 채용')
  assert.equal(model.state.categoryName, '프론트엔드')
  assert.equal(model.state.credited, false)
})

test('5초가 지나면 포인트가 오른다', () => {
  const now = 2_000_000
  const started = reduceFake(seedModel(world(now)), simStart('travel'), world(now))
  assert.equal(started.state.ad?.advertiser, '부산 관광(예시)')
  assert.equal(started.state.credited, false)
  const early = tickFake(started, now + 4999)
  assert.equal(early.state.credited, false)
  const done = tickFake(started, now + 5000)
  assert.equal(done.state.credited, true)
  assert.equal(done.state.todayPoints, 42 + 4.8)
  assert.equal(done.state.totalPoints, 186 + 4.8)
})

test('동의 거절은 광고를 지운다', () => {
  const now = 3_000_000
  const next = reduceFake(seedModel(world(now)), consent(false), world(now))
  assert.equal(next.state.consented, false)
  assert.equal(next.state.ad, null)
  assert.equal(next.state.status, 'idle')
})

test('최저 단가가 너무 높으면 광고가 없다', () => {
  const now = 4_000_000
  const seeded = seedModel(world(now))
  const next = reduceFake(
    seeded,
    { type: 'PREFS', prefs: { ...seeded.state.prefs, floorKrwPerView: 30 } },
    world(now),
  )
  assert.equal(next.state.ad, null)
  assert.match(next.state.notice || '', /조건에 맞는 광고/)
})
