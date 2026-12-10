import { expect, it } from 'vitest'
import { clusterVoices } from '../src/main/voices/cluster'

it('puts extra voices together when a rule caps the speaker count', () => {
  const voices = [
    ...Array.from({ length: 6 }, () => [1, 0.02, 0]),
    ...Array.from({ length: 6 }, () => [0, 1, 0.02]),
  ]
  expect(clusterVoices(voices).count).toBe(2)
  expect(clusterVoices(voices, undefined, 2).count).toBe(2)
  expect(clusterVoices(voices, undefined, 1).count).toBe(1)
})

import { diarizedSpeakerCount } from '../src/shared/speakerCount'

it('counts the owner on a call and the numbered voices in a room', () => {
  expect(diarizedSpeakerCount([{ track: 'me', speaker: null }, { track: 'them', speaker: 'Speaker 1' }, { track: 'them', speaker: 'Speaker 2' }])).toBe(3)
  expect(diarizedSpeakerCount([{ track: 'me', speaker: null }, { track: 'them', speaker: null }])).toBe(2)
  expect(diarizedSpeakerCount([{ track: 'me', speaker: 'Speaker 1' }, { track: 'me', speaker: 'Speaker 2' }])).toBe(2)
  expect(diarizedSpeakerCount([])).toBe(0)
})
