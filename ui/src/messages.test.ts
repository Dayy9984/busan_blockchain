import assert from 'node:assert/strict'
import test from 'node:test'
import { acceptPanelMessage } from '../../extension/src/protocol.js'
import { consent, heartbeat, hello, openAd, prefsMessage, simStart, simStop, defaultPrefs } from './model.ts'

test('패널로 나가는 메시지는 확장 프로토콜이 받는다', () => {
  const prefs = defaultPrefs(true)
  const samples = [hello(), heartbeat(), openAd(), simStop(), consent(true), consent(false), simStart('dev.frontend'), prefsMessage(prefs)]
  for (const msg of samples) {
    const accepted = acceptPanelMessage(msg)
    assert.ok(accepted, JSON.stringify(msg))
    assert.equal(accepted.type, msg.type)
  }
})

test('빈 주제 시뮬레이션은 프로토콜이 거절한다', () => {
  assert.equal(acceptPanelMessage(simStart('')), null)
})
