import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { SINGLE_PUT_BYTES, multipartPartSize } from '@dltech/atlas-core'

import type { ClipboardImage } from '../../ui/clipboard-image'
import { mountProbe } from '../../ui/hooks/__tests__/mention-reader-fixture'
import { fakeSessionClient, type FakeSessionClient } from './fake-session-client'
import { useSessionAttachments, type SessionAttachments } from '../use-session-attachments'

const SIZE = SINGLE_PUT_BYTES + 1
const PART = multipartPartSize(SIZE)
const PATHNAME = 'composer-uploads/huge.png'

type Sent = { action: string; part: number | null; bytes: number }

const partsSent: Sent[] = []
const fixtures: string[] = []

const jsonOf = (body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })

const serveMultipart = async (
  input: Parameters<typeof fetch>[0],
  init?: RequestInit,
): Promise<Response> => {
  const headers = new Headers(init?.headers)
  const sent: Sent = {
    action: headers.get('x-mpu-action') ?? '',
    part:
      headers.get('x-mpu-part-number') === null ? null : Number(headers.get('x-mpu-part-number')),
    bytes: init?.body instanceof Uint8Array ? init.body.byteLength : 0,
  }
  partsSent.push(sent)
  if (sent.action === 'create') return jsonOf({ key: 'key-1', uploadId: 'mpu-1' })
  if (sent.action === 'upload') return jsonOf({ etag: `etag-${sent.part}` })
  return jsonOf({ pathname: PATHNAME })
}

const sparseImageOf = (args: { name: string; size: number }): ClipboardImage => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-multipart-'))
  const path = join(home, args.name)
  writeFileSync(path, new Uint8Array(0))
  truncateSync(path, args.size)
  fixtures.push(home)
  return {
    path,
    mediaType: 'image/png',
    byteLength: args.size,
    delivery: 'inline' as ClipboardImage['delivery'],
  }
}

type Probe = { attachments: SessionAttachments | null; problems: string[] }

const probe: Probe = { attachments: null, problems: [] }

function Harness(props: { client: FakeSessionClient }): React.ReactNode {
  probe.attachments = useSessionAttachments({
    api: props.client.api,
    sessionId: 'session-1',
    onProblem: (reason) => probe.problems.push(reason),
  })
  return <text>{probe.attachments.held.length}</text>
}

const mount = async (): Promise<{
  client: FakeSessionClient
  act: (work: () => void | Promise<void>) => Promise<void>
  done: () => Promise<void>
}> => {
  probe.attachments = null
  probe.problems = []
  const client = fakeSessionClient({ onAuthLost: () => undefined })
  const harness = await mountProbe({
    render: (props: { client: FakeSessionClient }) => <Harness {...props} />,
    props: { client },
  })
  return { client, act: harness.act, done: harness.done }
}

const attachments = (): SessionAttachments => {
  if (probe.attachments === null) throw new Error('the probe never mounted')
  return probe.attachments
}

const settling = async (
  act: (work: () => void | Promise<void>) => Promise<void>,
  settled: () => boolean,
): Promise<void> => {
  for (let round = 0; round < 400; round += 1) {
    if (settled()) return
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
  }
}

afterEach(() => {
  partsSent.length = 0
  for (const home of fixtures) rmSync(home, { recursive: true, force: true })
  fixtures.length = 0
})

describe('useSessionAttachments past the upload cap', () => {
  test('sends the file to the multipart upload as ordered bounded parts', async () => {
    const stuck = globalThis.fetch
    const puts: string[] = []
    globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      if (init?.method !== 'POST') {
        puts.push(String(input))
        return new Response(null, { status: 200 })
      }
      return serveMultipart(input, init)
    }) as unknown as typeof fetch

    const mounted = await mount()
    try {
      await mounted.act(() =>
        attachments().attachImages([sparseImageOf({ name: 'huge.png', size: SIZE })]),
      )
      await settling(mounted.act, () => attachments().held.at(0)?.status === 'ready')

      expect(puts).toEqual([])
      expect(mounted.client.calls.presignUpload[0]).toEqual({
        name: 'huge.png',
        size: SIZE,
        mediaType: 'image/png',
      })
      const actions = partsSent.map((sent) => sent.action)
      expect(actions[0]).toBe('create')
      expect(actions.at(-1)).toBe('complete')
      const uploads = partsSent.filter((sent) => sent.action === 'upload')
      expect(uploads.map((sent) => sent.part)).toEqual(uploads.map((_, index) => index + 1))
      expect(uploads[0]?.bytes).toBe(PART)
      expect(uploads.at(-1)?.bytes).toBe(SIZE - PART * (uploads.length - 1))

      expect(attachments().held[0]?.status).toBe('ready')
      expect(attachments().payload().uploads[0]?.name).toBe('huge.png')
      expect(mounted.client.calls.discardUpload).toEqual([])
    } finally {
      globalThis.fetch = stuck
      await mounted.done()
    }
  }, 30_000)

  test('removing it aborts the transfer and discards the object', async () => {
    const stuck = globalThis.fetch
    globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      if (headers.get('x-mpu-action') === 'upload') {
        await new Promise<void>((_resolve, reject) => {
          const signal = init?.signal
          if (signal === null || signal === undefined) return
          signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        })
        return jsonOf({ etag: 'etag-1' })
      }
      return serveMultipart(input, init)
    }) as unknown as typeof fetch

    const mounted = await mount()
    try {
      await mounted.act(() =>
        attachments().attachImages([sparseImageOf({ name: 'huge.png', size: SIZE })]),
      )
      await settling(mounted.act, () => partsSent.some((sent) => sent.action === 'upload'))

      const held = attachments().held[0]
      if (held === undefined) throw new Error('the file was never held')
      expect(held.status).toBe('uploading')

      await mounted.act(() => attachments().remove(held.id))
      await settling(mounted.act, () => mounted.client.calls.discardUpload.length === 1)

      expect(attachments().held).toEqual([])
      expect(mounted.client.calls.discardUpload).toEqual([PATHNAME])
      expect(probe.problems).toEqual([])
    } finally {
      globalThis.fetch = stuck
      await mounted.done()
    }
  }, 30_000)

  test('removing it before the presign returns starts no transfer', async () => {
    const stuck = globalThis.fetch
    const posts: string[] = []
    globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      posts.push(String(input))
      return serveMultipart(input, init)
    }) as unknown as typeof fetch

    const mounted = await mount()
    try {
      const presign = mounted.client.api.presignUpload
      let release: (() => void) | null = null
      mounted.client.api.presignUpload = async (input) => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return presign(input)
      }

      await mounted.act(() =>
        attachments().attachImages([sparseImageOf({ name: 'huge.png', size: SIZE })]),
      )
      const held = attachments().held[0]
      if (held === undefined) throw new Error('the file was never held')

      await mounted.act(() => attachments().remove(held.id))
      await mounted.act(async () => {
        release?.()
      })
      await settling(mounted.act, () => mounted.client.calls.discardUpload.length === 1)

      expect(posts).toEqual([])
      expect(partsSent).toEqual([])
      expect(attachments().held).toEqual([])
      expect(mounted.client.calls.discardUpload).toEqual([PATHNAME])
      expect(probe.problems).toEqual([])
    } finally {
      globalThis.fetch = stuck
      await mounted.done()
    }
  }, 30_000)

  test('a refused part is reported and marks the attachment failed', async () => {
    const stuck = globalThis.fetch
    globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      if (headers.get('x-mpu-action') === 'upload') {
        return new Response('nope', { status: 400 })
      }
      return serveMultipart(input, init)
    }) as unknown as typeof fetch

    const mounted = await mount()
    try {
      await mounted.act(() =>
        attachments().attachImages([sparseImageOf({ name: 'huge.png', size: SIZE })]),
      )
      await settling(mounted.act, () => attachments().held.at(0)?.status === 'failed')

      expect(attachments().held[0]?.status).toBe('failed')
      expect(probe.problems).toEqual(['could not attach huge.png: multipart upload answered 400'])
    } finally {
      globalThis.fetch = stuck
      await mounted.done()
    }
  }, 30_000)
})
