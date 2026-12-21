import { describe, expect, it } from 'bun:test'

import type { ThreadOwner } from '@dltech/atlas-control/postgres'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import type { PodArtifactFile } from '@dltech/atlas-plugin-sdk'

import type { ArtifactsPort } from '../artifacts-port'
import { localArtifactsOf } from '../local-artifacts-control'

const OWNER: ThreadOwner = { userId: 'usr_1', projectId: null, project: null, groupId: null }
const NOW = '2026-12-03T10:00:00.000Z'
const ARTIFACT = { name: 'demo', subdomain: 'sub-demo', url: 'https://demo.byatlas.site' }
const FILE: PodArtifactFile = {
  path: 'index.html',
  tree: 'src',
  sha256: 'a'.repeat(64),
  size: 12,
  type: 'text/html',
}

const countingPort = (): { port: ArtifactsPort; calls: string[] } => {
  const calls: string[] = []
  const port: ArtifactsPort = {
    list: async () => [],
    create: async ({ name }) => {
      calls.push(`create:${name}`)
      return { ...ARTIFACT, name }
    },
    beginPublish: async ({ files }) => {
      calls.push('beginPublish')
      return {
        artifactId: 'art_1',
        version: 1,
        previewUploadUrl: 'https://upload.test/preview.jpg',
        uploads: files.map((file) => ({
          path: file.path,
          tree: file.tree,
          url: `https://upload.test/${file.path}`,
        })),
      }
    },
    commitPublish: async () => {
      calls.push('commitPublish')
      return ARTIFACT
    },
    source: async () => [],
    delete: async ({ name }) => {
      calls.push(`remove:${name}`)
      return { ...ARTIFACT, name }
    },
    data: {
      list: async () => [],
      get: async () => null,
      set: async ({ key, value }) => {
        calls.push(`set:${key}:${JSON.stringify(value)}`)
        return { key, size: Buffer.byteLength(JSON.stringify(value)), updatedAt: NOW }
      },
      delete: async ({ key }) => {
        calls.push(`delete:${key}`)
        return true
      },
    },
  }
  return { port, calls }
}

describe('localArtifactsOf', () => {
  const database = useTestDatabase()
  const { db } = database()
  const ownerOf = async (): Promise<ThreadOwner> => OWNER
  const controlOf = (port: ArtifactsPort) => localArtifactsOf({ db, artifacts: port, ownerOf })

  it('runs a keyed create once and answers the recorded artifact on replay', async () => {
    const { port, calls } = countingPort()
    const control = controlOf(port)
    const call = { threadId: 'thr_1', stepKey: 'call-1.artifacts.create', name: 'demo' }

    const first = await control.create(call)
    const replay = await control.create(call)

    expect(replay).toEqual(first)
    expect(replay).toEqual(ARTIFACT)
    expect(calls).toEqual(['create:demo'])
  })

  it('answers a replayed beginPublish with the recorded uploads', async () => {
    const { port, calls } = countingPort()
    const control = controlOf(port)
    const call = {
      threadId: 'thr_1',
      stepKey: 'call-1.artifacts.beginPublish',
      name: 'demo',
      files: [FILE],
    }

    const first = await control.beginPublish(call)
    const replay = await control.beginPublish(call)

    expect(replay).toEqual(first)
    expect(replay.uploads).toHaveLength(1)
    expect(replay.previewUploadUrl).toBe('https://upload.test/preview.jpg')
    expect(calls).toEqual(['beginPublish'])
  })

  it('answers a replayed commitPublish with the recorded artifact', async () => {
    const { port, calls } = countingPort()
    const control = controlOf(port)
    const call = {
      threadId: 'thr_1',
      stepKey: 'call-1.artifacts.commitPublish',
      commit: { artifactId: 'art_1', version: 1 },
    }

    const first = await control.commitPublish(call)
    const replay = await control.commitPublish(call)

    expect(replay).toEqual(first)
    expect(calls).toEqual(['commitPublish'])
  })

  it('keeps the first data.set answer, so a replay cannot overwrite a newer value', async () => {
    const { port, calls } = countingPort()
    const control = controlOf(port)

    const first = await control.data.set({
      threadId: 'thr_1',
      stepKey: 'call-1.artifacts.data.set',
      name: 'demo',
      key: 'title',
      value: 'first',
    })
    const newer = await control.data.set({
      threadId: 'thr_1',
      stepKey: 'call-2.artifacts.data.set',
      name: 'demo',
      key: 'title',
      value: 'second',
    })
    const replay = await control.data.set({
      threadId: 'thr_1',
      stepKey: 'call-1.artifacts.data.set',
      name: 'demo',
      key: 'title',
      value: 'first',
    })

    expect(replay).toEqual(first)
    expect(newer).not.toEqual(first)
    expect(calls).toEqual(['set:title:"first"', 'set:title:"second"'])
  })

  it('answers a replayed data.delete with the recorded boolean', async () => {
    const { port, calls } = countingPort()
    const control = controlOf(port)
    const call = {
      threadId: 'thr_1',
      stepKey: 'call-1.artifacts.data.delete',
      name: 'demo',
      key: 'title',
    }

    expect(await control.data.delete(call)).toBe(true)
    expect(await control.data.delete(call)).toBe(true)
    expect(calls).toEqual(['delete:title'])
  })

  it('deletes an artifact once and answers the recorded artifact on replay', async () => {
    const { port, calls } = countingPort()
    const control = controlOf(port)
    const call = { threadId: 'thr_1', stepKey: 'call-1.artifacts.delete', name: 'demo' }

    expect(await control.delete(call)).toEqual(ARTIFACT)
    expect(await control.delete(call)).toEqual(ARTIFACT)
    expect(calls).toEqual(['remove:demo'])
  })

  it('runs the mutation again under a new step key, and with no step key at all', async () => {
    const { port, calls } = countingPort()
    const control = controlOf(port)

    await control.create({ threadId: 'thr_1', stepKey: 'call-1.artifacts.create', name: 'demo' })
    await control.create({ threadId: 'thr_1', stepKey: 'call-2.artifacts.create', name: 'demo' })
    await control.create({ threadId: 'thr_1', name: 'demo' })
    await control.create({ threadId: 'thr_1', name: 'demo' })

    expect(calls).toEqual(['create:demo', 'create:demo', 'create:demo', 'create:demo'])
  })
})
