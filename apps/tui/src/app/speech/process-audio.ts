import { spawn } from 'node:child_process'
import { accessSync, constants, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { ISpeechAudio, ISpeechAudioEvents } from '@dltech/atlas-client/speech'

import {
  mp3DurationMs,
  playerCommandOf,
  playerKindOf,
  type PlayerCommand,
  type PlayerKind,
  type PlayerProcess,
  SPEECH_PLAYER_MISSING,
  restartsSentenceOnResume,
} from './player-command'

const PROGRESS_MS = 250

export type SpeechAudioDeps = {
  binaries: ReadonlySet<string>
  fetchBytes: (url: string) => Promise<Uint8Array>
  writeClip: (bytes: Uint8Array) => string
  removeClip: (path: string) => void
  launch: (command: PlayerCommand) => PlayerProcess
  now: () => number
}

type Clip = { path: string; durationMs: number | null }

const launchProcess = (command: PlayerCommand): PlayerProcess => {
  const child = spawn(command.command, [...command.args], { stdio: 'ignore' })
  let exited = false
  return {
    onExit: (handler) => {
      child.on('error', () => {
        if (exited) return
        exited = true
        handler(1)
      })
      child.on('exit', (code) => {
        if (exited) return
        exited = true
        handler(code)
      })
    },
    kill: () => {
      if (!child.killed) child.kill()
    },
  }
}

const tempClip = (): { writeClip: SpeechAudioDeps['writeClip']; removeClip: () => void } => {
  const directory = mkdtempSync(join(tmpdir(), 'atlas-speech-'))
  const clipPath = join(directory, 'clip.mp3')
  return {
    writeClip: (bytes) => {
      writeFileSync(clipPath, bytes)
      return clipPath
    },
    removeClip: () => rmSync(directory, { force: true, recursive: true }),
  }
}

export const binariesOnPath = (
  searchPath: string = process.env.PATH ?? '',
): ReadonlySet<string> => {
  const found = new Set<string>()
  const directories = searchPath.split(':').filter((entry) => entry !== '')
  for (const name of ['mpv', 'ffplay', 'afplay']) {
    for (const directory of directories) {
      try {
        accessSync(join(directory, name), constants.X_OK)
        found.add(name)
        break
      } catch {}
    }
  }
  return found
}

export function createProcessAudio(
  deps: SpeechAudioDeps,
  events: ISpeechAudioEvents,
): ISpeechAudio {
  const kind: PlayerKind | null = playerKindOf(deps.binaries)
  const held = new Map<string, Clip>()
  let child: PlayerProcess | null = null
  let timer: ReturnType<typeof setInterval> | null = null
  let current: Clip | null = null
  let startedAt = 0
  let fromMs = 0
  let rate = 1
  let generation = 0

  const elapsedMs = (): number => fromMs + Math.round((deps.now() - startedAt) * rate)

  const stopTimer = (): void => {
    if (timer === null) return
    clearInterval(timer)
    timer = null
  }

  const stopChild = (): void => {
    stopTimer()
    const held = child
    child = null
    held?.kill()
  }

  const start = (): void => {
    if (kind === null || current === null) {
      events.onError({ error: new Error(SPEECH_PLAYER_MISSING) })
      return
    }
    const mine = generation
    startedAt = deps.now()
    const launched = deps.launch(playerCommandOf({ kind, file: current.path, rate, fromMs }))
    child = launched
    launched.onExit((code) => {
      if (mine !== generation || child !== launched) return
      child = null
      stopTimer()
      if (code === 0) events.onEnded()
      else events.onError({ error: new Error(`the player stopped with code ${code ?? 'none'}`) })
    })
    timer = setInterval(() => {
      const capped = current?.durationMs ?? Number.MAX_SAFE_INTEGER
      events.onProgress({ elapsedMs: Math.min(capped, elapsedMs()) })
    }, PROGRESS_MS)
  }

  const clipFor = async (url: string): Promise<Clip | null> => {
    const known = held.get(url)
    if (known !== undefined) return known
    const bytes = await deps.fetchBytes(url)
    const clip = { path: deps.writeClip(bytes), durationMs: mp3DurationMs(bytes) }
    held.set(url, clip)
    return clip
  }

  return {
    play: (args) => {
      const mine = (generation += 1)
      stopChild()
      rate = args.rate
      fromMs = args.fromMs
      void clipFor(args.url).then(
        (clip) => {
          if (mine !== generation) return
          current = clip
          if (clip === null) return
          if (clip.durationMs !== null) events.onDuration({ durationMs: clip.durationMs })
          start()
        },
        (error: unknown) => {
          if (mine !== generation) return
          events.onError({ error })
        },
      )
    },
    pause: () => {
      const reached = elapsedMs()
      const limit = current?.durationMs
      generation += 1
      stopChild()
      fromMs = limit === null || limit === undefined ? reached : Math.min(limit, reached)
    },
    setRate: (args) => {
      const at = elapsedMs()
      rate = args.rate
      fromMs = at
      if (child === null || current === null) return
      if (kind !== null && restartsSentenceOnResume(kind)) fromMs = 0
      generation += 1
      stopChild()
      start()
    },
    stop: () => {
      generation += 1
      stopChild()
      current = null
      fromMs = 0
      for (const clip of held.values()) deps.removeClip(clip.path)
      held.clear()
    },
    dispose: () => {
      generation += 1
      stopChild()
      current = null
      for (const clip of held.values()) deps.removeClip(clip.path)
      held.clear()
    },
  }
}

export function processSpeechAudio(
  events: ISpeechAudioEvents,
  binaries: ReadonlySet<string>,
): ISpeechAudio {
  const temp = tempClip()
  const audio = createProcessAudio(
    {
      binaries,
      fetchBytes: async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer()),
      writeClip: temp.writeClip,
      removeClip: temp.removeClip,
      launch: launchProcess,
      now: () => Date.now(),
    },
    events,
  )
  const killOnExit = (): void => audio.stop()
  process.once('exit', killOnExit)
  return {
    play: audio.play,
    pause: audio.pause,
    setRate: audio.setRate,
    stop: audio.stop,
    dispose: () => {
      process.off('exit', killOnExit)
      audio.dispose()
    },
  }
}
