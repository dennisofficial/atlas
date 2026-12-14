import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'bun:test'

import type { ISpeechAudioEvents } from '@dltech/atlas-client/speech'

import { createProcessAudio, createTempClips, type SpeechAudioDeps } from '../process-audio'
import type { PlayerCommand } from '../player-command'

const directoryRoot = (): string =>
  `${tmpdir()}/atlas-speech-spec-${process.pid}-${Math.random().toString(16).slice(2)}`

const eventsOf = (): ISpeechAudioEvents => ({
  onProgress: () => undefined,
  onDuration: () => undefined,
  onEnded: () => undefined,
  onError: () => undefined,
})

const harnessOf = (fetchBytes: SpeechAudioDeps['fetchBytes']) => {
  const writes: string[] = []
  const launches: PlayerCommand[] = []
  let removals = 0
  const deps: SpeechAudioDeps = {
    binaries: new Set(['mpv']),
    fetchBytes,
    writeClip: ({ url }) => {
      const path = `/tmp/atlas-spec/${url}.mp3`
      writes.push(path)
      return path
    },
    removeClips: () => {
      removals += 1
    },
    launch: (command) => {
      launches.push(command)
      return { onExit: () => undefined, kill: () => undefined }
    },
    now: () => 0,
  }
  return { deps, writes, launches, removals: () => removals }
}

const settle = async (): Promise<void> => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

describe('createTempClips', () => {
  it('writes one file per url so two clips never share a path', () => {
    const root = directoryRoot()
    mkdirSync(root, { recursive: true })
    try {
      const clips = createTempClips(() => root)
      const first = clips.writeClip({ url: 'clip-a', bytes: new Uint8Array([1]) })
      const second = clips.writeClip({ url: 'clip-b', bytes: new Uint8Array([2]) })
      expect(first).not.toBe(second)
      expect(existsSync(first)).toBe(true)
      expect(existsSync(second)).toBe(true)
    } finally {
      rmSync(root, { force: true, recursive: true })
    }
  })

  it('recreates the temp directory after a stop clears it', () => {
    const root = directoryRoot()
    mkdirSync(root, { recursive: true })
    try {
      const clips = createTempClips(() => root)
      const before = clips.writeClip({ url: 'clip-a', bytes: new Uint8Array([1]) })
      clips.removeClips()
      expect(existsSync(before)).toBe(false)
      const after = clips.writeClip({ url: 'clip-a', bytes: new Uint8Array([1]) })
      expect(existsSync(after)).toBe(true)
    } finally {
      rmSync(root, { force: true, recursive: true })
    }
  })
})

describe('createProcessAudio', () => {
  it('plays each url from its own file and reuses the cached one', async () => {
    const harness = harnessOf(async (url) => new Uint8Array([url.charCodeAt(0)]))
    const audio = createProcessAudio(harness.deps, eventsOf())
    audio.play({ url: 'A', rate: 1, fromMs: 0 })
    await settle()
    audio.play({ url: 'B', rate: 1, fromMs: 0 })
    await settle()
    audio.play({ url: 'A', rate: 1, fromMs: 0 })
    await settle()

    expect(harness.writes).toEqual(['/tmp/atlas-spec/A.mp3', '/tmp/atlas-spec/B.mp3'])
    expect(harness.launches[0]?.args.at(-1)).toBe('/tmp/atlas-spec/A.mp3')
    expect(harness.launches[1]?.args.at(-1)).toBe('/tmp/atlas-spec/B.mp3')
    expect(harness.launches[2]?.args.at(-1)).toBe('/tmp/atlas-spec/A.mp3')
  })

  it('drops a download that finishes after stop instead of writing a leaked file', async () => {
    const harness = harnessOf(() => new Promise<Uint8Array>(() => undefined))
    const audio = createProcessAudio(harness.deps, eventsOf())
    audio.play({ url: 'A', rate: 1, fromMs: 0 })
    await settle()
    audio.stop()
    expect(harness.writes).toEqual([])
    expect(harness.launches).toEqual([])
    expect(harness.removals()).toBeGreaterThanOrEqual(1)
  })
})
