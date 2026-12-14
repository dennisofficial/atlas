import { describe, expect, test } from 'bun:test'

import {
  mp3DurationMs,
  playerCommandOf,
  playerKindOf,
  SPEECH_PLAYER_MISSING,
} from '../player-command'

const zeros = (count: number): number[] => new Array<number>(count).fill(0)

const mpegFrame = (args: { bytes: number; prefix?: readonly number[] }): Uint8Array =>
  new Uint8Array([...(args.prefix ?? []), 0xff, 0xfb, 0x90, 0x00, ...zeros(args.bytes)])

describe('playerKindOf', () => {
  test('takes the first player on PATH in chain order', () => {
    expect(playerKindOf(new Set(['mpv', 'ffplay', 'afplay']))).toBe('mpv')
    expect(playerKindOf(new Set(['ffplay', 'afplay']))).toBe('ffplay')
    expect(playerKindOf(new Set(['afplay']))).toBe('afplay')
  })

  test('reports nothing when no player is installed', () => {
    expect(playerKindOf(new Set())).toBeNull()
    expect(SPEECH_PLAYER_MISSING).toBe('Read aloud needs mpv, ffplay or afplay')
  })
})

describe('playerCommandOf', () => {
  test('mpv keeps pitch and starts at the resumed offset', () => {
    expect(playerCommandOf({ kind: 'mpv', file: '/tmp/a.mp3', rate: 1.5, fromMs: 1250 })).toEqual({
      command: 'mpv',
      args: ['--no-video', '--really-quiet', '--speed=1.5', '--start=1.250', '/tmp/a.mp3'],
    })
  })

  test('ffplay matches the speed with atempo and seeks with -ss', () => {
    expect(playerCommandOf({ kind: 'ffplay', file: '/tmp/a.mp3', rate: 2, fromMs: 0 })).toEqual({
      command: 'ffplay',
      args: [
        '-nodisp',
        '-autoexit',
        '-loglevel',
        'quiet',
        '-ss',
        '0.000',
        '-af',
        'atempo=2',
        '/tmp/a.mp3',
      ],
    })
  })

  test('afplay takes the rate and has no start offset', () => {
    expect(
      playerCommandOf({ kind: 'afplay', file: '/tmp/a.mp3', rate: 1.25, fromMs: 900 }),
    ).toEqual({
      command: 'afplay',
      args: ['-r', '1.25', '/tmp/a.mp3'],
    })
  })
})

describe('mp3DurationMs', () => {
  test('estimates a constant-bitrate clip from its first frame bitrate', () => {
    expect(mp3DurationMs(mpegFrame({ bytes: 15996 }))).toBe(1000)
  })

  test('skips an ID3v2 tag before the first frame', () => {
    const tagged = mpegFrame({ bytes: 15996, prefix: [0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0] })
    expect(mp3DurationMs(tagged)).toBe(1000)
  })

  test('prefers a Xing frame count when the encoder wrote one', () => {
    const xing = new Uint8Array([
      0xff,
      0xfb,
      0x90,
      0x00,
      0x58,
      0x69,
      0x6e,
      0x67,
      0x00,
      0x00,
      0x00,
      0x01,
      0x00,
      0x00,
      0x00,
      0x64,
      ...zeros(64),
    ])
    expect(mp3DurationMs(xing)).toBe(2612)
  })

  test('reports nothing for bytes that are not an mp3', () => {
    expect(mp3DurationMs(new Uint8Array(zeros(400)))).toBeNull()
  })
})
