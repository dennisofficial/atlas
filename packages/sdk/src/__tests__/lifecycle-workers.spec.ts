import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'

import { EAgentStatus, type AgentStatus } from '../lifecycle'
import {
  afterLease,
  collect,
  killAndWait,
  lineOf,
  linesOf,
  parsedOf,
  payloadOf,
  send,
  spawnWorker,
  type WorkerArgs,
} from './runtime-fixtures/lifecycle-ipc'

const ROOT = mkdtempSync(join(tmpdir(), 'atlas-lifecycle-'))

afterAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
})

type Scene = { dir: string; db: string; thread: string }

type Outcome = {
  command: string
  status: string
  stopReason: string | null
  text: string | null
  requests: number
}

const sceneOf = (name: string): Scene => {
  const dir = mkdtempSync(join(ROOT, `${name}-`))
  return { dir, db: join(dir, 'threads.db'), thread: name }
}

const effectsOf = (dir: string): readonly string[] => {
  const path = join(dir, 'effects')
  return existsSync(path)
    ? readFileSync(path, 'utf8')
        .split('\n')
        .filter((line) => line !== '')
    : []
}

const statusRead = async (scene: Scene): Promise<{ status: AgentStatus; requests: number }> => {
  const run = await collect(spawnWorker({ ...scene, mode: 'status', script: 'gate' }))
  const statusLine = lineOf(run.stdout, 'STATUS ')
  if (statusLine === undefined) {
    throw new Error(`worker printed no STATUS (exit ${run.code})\n${run.stdout}\n${run.stderr}`)
  }
  const requests = lineOf(run.stdout, 'REQUESTS ')
  return {
    status: parsedOf<AgentStatus>(statusLine),
    requests: Number(requests === undefined ? NaN : payloadOf(requests)),
  }
}

const runOnce = async (
  scene: Scene,
  script: WorkerArgs['script'],
  command: 'run' | 'resume',
): Promise<{ result: Outcome; status: AgentStatus }> => {
  const worker = spawnWorker({ ...scene, mode: 'run', script })
  const lines = linesOf(worker)
  try {
    await lines.waitFor((line) => line === 'READY')
    await send(worker, command)
    const result = parsedOf<Outcome>(await lines.waitFor((line) => line.startsWith('RESULT ')))
    const error = lines.seen.find((line) => line.startsWith('ERROR '))
    if (error !== undefined) throw new Error(`worker reported ${error}`)
    await send(worker, 'status')
    return {
      result,
      status: parsedOf<AgentStatus>(await lines.waitFor((line) => line.startsWith('STATUS '))),
    }
  } finally {
    await killAndWait(worker)
  }
}

describe('lifecycle trials', () => {
  test('another process reads status without claiming the lease or calling the model', async () => {
    const scene = sceneOf('status')
    const idle = await statusRead(scene)
    expect(idle.status.status).toBe(EAgentStatus.Idle)
    expect(idle.status.pendingInputs).toBe(0)
    expect(idle.requests).toBe(0)

    const worker = spawnWorker({ ...scene, mode: 'run', script: 'gate' })
    const lines = linesOf(worker)
    try {
      await lines.waitFor((line) => line === 'READY')
      await send(worker, 'run')
      await lines.waitFor((line) => line === 'REQUEST 1')
      await lines.waitFor((line) => line === 'HOLDING')

      const running = await statusRead(scene)
      expect(running.status.status).toBe(EAgentStatus.Running)
      expect(typeof running.status.pendingInputs).toBe('number')
      expect(running.requests).toBe(0)

      await send(worker, 'release')
      const result = parsedOf<Outcome>(await lines.waitFor((line) => line.startsWith('RESULT ')))
      expect(result.status).toBe(ETurnStatus.Completed)
      expect(result.text).toBe('gated')
      expect(effectsOf(scene.dir)).toEqual(['model 1'])
    } finally {
      await killAndWait(worker)
    }
  }, 60_000)

  test('pause on the owner frees the lease and a fresh worker resumes the turn once', async () => {
    const scene = sceneOf('pause')
    const owner = spawnWorker({ ...scene, mode: 'run', script: 'tool-then-text' })
    const lines = linesOf(owner)
    let paused: AgentStatus
    let result: Outcome
    try {
      await lines.waitFor((line) => line === 'READY')
      await send(owner, 'run')
      await lines.waitFor((line) => line === 'TOOL-HOLDING')
      await send(owner, 'pause')
      await send(owner, 'release')
      paused = parsedOf<AgentStatus>(await lines.waitFor((line) => line.startsWith('PAUSED ')))
      result = parsedOf<Outcome>(await lines.waitFor((line) => line.startsWith('RESULT ')))
      const error = lines.seen.find((line) => line.startsWith('ERROR '))
      if (error !== undefined) throw new Error(`owner reported ${error}`)
    } finally {
      await killAndWait(owner)
    }

    expect(paused.status).toBe(EAgentStatus.Paused)
    expect(result.status).toBe('relocation-paused')
    expect(result.status).toBe(ETurnStatus.HandoffPaused)
    expect(effectsOf(scene.dir)).toEqual(['model 1', 'tool'])

    const resumed = await runOnce(scene, 'text', 'resume')
    expect(resumed.result.status).toBe(ETurnStatus.Completed)
    expect(resumed.result.text).toBe('recovered')
    expect(resumed.result.requests).toBe(1)
    expect(resumed.status.status).toBe(EAgentStatus.Completed)
    expect(effectsOf(scene.dir)).toEqual(['model 1', 'tool', 'model 1'])
  }, 60_000)

  test('a worker killed mid-turn is recoverable after expiry and its resume calls the model once', async () => {
    const scene = sceneOf('recoverable')
    const worker = spawnWorker({ ...scene, mode: 'run', script: 'gate' })
    const lines = linesOf(worker)
    try {
      await lines.waitFor((line) => line === 'READY')
      await send(worker, 'run')
      await lines.waitFor((line) => line === 'REQUEST 1')
    } finally {
      await killAndWait(worker)
    }

    const before = await statusRead(scene)
    expect(before.status.status).toBe(EAgentStatus.Running)
    await afterLease()
    const after = await statusRead(scene)
    expect(after.status.status).toBe(EAgentStatus.Recoverable)

    const resumed = await runOnce(scene, 'text', 'resume')
    expect(resumed.result.status).toBe(ETurnStatus.Completed)
    expect(resumed.result.text).toBe('recovered')
    expect(resumed.result.requests).toBe(1)
    expect(resumed.status.status).toBe(EAgentStatus.Completed)
    expect(effectsOf(scene.dir)).toEqual(['model 1', 'model 1'])
  }, 60_000)

  test('stop records its intent before abort, and a killed stopper reads cancelled after expiry', async () => {
    const scene = sceneOf('stop')
    const worker = spawnWorker({ ...scene, mode: 'run', script: 'gate' })
    const lines = linesOf(worker)
    let stopping: AgentStatus
    try {
      await lines.waitFor((line) => line === 'READY')
      await send(worker, 'run')
      await lines.waitFor((line) => line === 'REQUEST 1')
      await send(worker, 'stop')
      await lines.waitFor((line) => line === 'ABORTING')
      expect(lines.seen.some((line) => line.startsWith('STOPPED '))).toBe(false)
      await send(worker, 'status')
      stopping = parsedOf<AgentStatus>(await lines.waitFor((line) => line.startsWith('STATUS ')))
    } finally {
      await killAndWait(worker)
    }

    expect(stopping.status).toBe(EAgentStatus.Stopping)
    await afterLease()
    const after = await statusRead(scene)
    expect(after.status.status).toBe(EAgentStatus.Cancelled)

    const resumed = await runOnce(scene, 'text', 'resume')
    expect(resumed.result.status).toBe(ETurnStatus.Idle)
    expect(resumed.result.requests).toBe(0)
    expect(resumed.status.status).toBe(EAgentStatus.Cancelled)
    expect(effectsOf(scene.dir)).toEqual(['model 1'])
  }, 60_000)
})
