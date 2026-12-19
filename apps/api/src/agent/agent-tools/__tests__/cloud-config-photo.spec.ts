import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'bun:test'

import { MAX_INLINE_BYTES, toThreadId, type ToolOutcome } from '@dltech/atlas-core'

import type { ProjectPhotoPort, ProjectPhotoView } from '../../project-photos/project-photo-port'
import { CloudConfigTool } from '../cloud-config'
import { PHOTO_SCOPE_REASON } from '../cloud-config-photo'
import { fakeCloudConfig, fakePersonalConfig } from './support-cloud-config'
import { files } from '@dltech/atlas-tools/__tests__/support'

const OWNER = 'user-1'
const PROJECT = 'prj_1'
const PHOTO_URL = 'https://api.test/v1/project-photos/abc.webp'

let root = ''

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'atlas-cloud-photo-'))
  await writeFile(join(root, 'logo.png'), new Uint8Array([1, 2, 3]))
  await writeFile(join(root, 'huge.png'), new Uint8Array(MAX_INLINE_BYTES + 1))
})

type FakePhotos = { port: ProjectPhotoPort; stored: Uint8Array[]; removed: string[] }

const fakePhotos = (
  view: ProjectPhotoView | null = { ownerUserId: OWNER, photoUrl: null },
): FakePhotos => {
  const stored: Uint8Array[] = []
  const removed: string[] = []
  let current = view
  return {
    stored,
    removed,
    port: {
      projectOf: async () => current,
      set: async ({ bytes }) => {
        stored.push(bytes)
        if (current !== null) current = { ...current, photoUrl: PHOTO_URL }
        return { photoUrl: PHOTO_URL }
      },
      remove: async ({ projectId }) => {
        removed.push(projectId)
        if (current !== null) current = { ...current, photoUrl: null }
      },
    },
  }
}

const toolOf = (photos: FakePhotos | undefined): CloudConfigTool =>
  new CloudConfigTool({
    personal: fakePersonalConfig().client,
    project: fakeCloudConfig().client,
    photo:
      photos === undefined
        ? undefined
        : { photos: photos.port, files, projectId: PROJECT, userId: OWNER },
  })

const invoke = (tool: CloudConfigTool, input: unknown): Promise<ToolOutcome> =>
  tool.invoke({
    input,
    signal: new AbortController().signal,
    idempotencyKey: 'key-1',
    projectDirectory: root,
    activeWorktree: undefined,
    threadId: toThreadId('thr_1'),
  })

const textOf = (outcome: ToolOutcome): string => (outcome.ok ? outcome.modelText : outcome.reason)

describe('CloudConfigTool kind photo', () => {
  it('sets the project photo from an image file in the sandbox', async () => {
    const photos = fakePhotos()

    const set = await invoke(toolOf(photos), {
      kind: 'photo',
      action: 'set',
      path: join(root, 'logo.png'),
    })

    expect(set.ok).toBe(true)
    expect(set.ok && set.output).toEqual({ photoUrl: PHOTO_URL })
    expect(photos.stored).toEqual([new Uint8Array([1, 2, 3])])
  })

  it('resolves a relative path against the project directory', async () => {
    const photos = fakePhotos()

    await invoke(toolOf(photos), { kind: 'photo', action: 'set', path: 'logo.png' })

    expect(photos.stored).toHaveLength(1)
  })

  it('refuses a file over 5 MiB before reading it', async () => {
    const photos = fakePhotos()

    const set = await invoke(toolOf(photos), { kind: 'photo', action: 'set', path: 'huge.png' })

    expect(textOf(set)).toContain('larger than 5 MiB')
    expect(photos.stored).toHaveLength(0)
  })

  it('needs a path to set', async () => {
    const set = await invoke(toolOf(fakePhotos()), { kind: 'photo', action: 'set' })

    expect(textOf(set)).toBe('path is required for this action')
  })

  it('refuses a scope other than project', async () => {
    const photos = fakePhotos()

    const set = await invoke(toolOf(photos), {
      scope: 'personal',
      kind: 'photo',
      action: 'set',
      path: 'logo.png',
    })

    expect(textOf(set)).toBe(PHOTO_SCOPE_REASON)
    expect(photos.stored).toHaveLength(0)
  })

  it('refuses a session without a project', async () => {
    const set = await invoke(toolOf(undefined), { kind: 'photo', action: 'set', path: 'logo.png' })

    expect(textOf(set)).toBe(PHOTO_SCOPE_REASON)
  })

  it('refuses a project that another user owns', async () => {
    const photos = fakePhotos({ ownerUserId: 'user-2', photoUrl: null })

    const set = await invoke(toolOf(photos), { kind: 'photo', action: 'set', path: 'logo.png' })

    expect(textOf(set)).toBe('only the owner of this project can change its photo')
    expect(photos.stored).toHaveLength(0)
  })

  it('refuses a project that no longer exists', async () => {
    const read = await invoke(toolOf(fakePhotos(null)), { kind: 'photo', action: 'read' })

    expect(textOf(read)).toBe('the project of this session no longer exists')
  })

  it('reads whether a photo is set', async () => {
    const tool = toolOf(fakePhotos({ ownerUserId: OWNER, photoUrl: PHOTO_URL }))

    expect(textOf(await invoke(tool, { kind: 'photo', action: 'read' }))).toBe(
      `Project photo: ${PHOTO_URL}`,
    )
    expect(textOf(await invoke(toolOf(fakePhotos()), { kind: 'photo', action: 'list' }))).toBe(
      'This project has no photo.',
    )
  })

  it('removes the photo', async () => {
    const photos = fakePhotos({ ownerUserId: OWNER, photoUrl: PHOTO_URL })
    const tool = toolOf(photos)

    const removed = await invoke(tool, { kind: 'photo', action: 'remove' })

    expect(textOf(removed)).toBe('Removed the project photo.')
    expect(photos.removed).toEqual([PROJECT])
    expect(textOf(await invoke(tool, { kind: 'photo', action: 'read' }))).toBe(
      'This project has no photo.',
    )
  })

  it('reports a rejected image as a failure', async () => {
    const photos = fakePhotos()
    const tool = new CloudConfigTool({
      personal: fakePersonalConfig().client,
      photo: {
        photos: {
          ...photos.port,
          set: () => Promise.reject(new Error('the image could not be decoded')),
        },
        files,
        projectId: PROJECT,
        userId: OWNER,
      },
    })

    const set = await invoke(tool, { kind: 'photo', action: 'set', path: 'logo.png' })

    expect(textOf(set)).toBe('the image could not be decoded')
  })
})
