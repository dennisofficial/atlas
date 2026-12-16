import { describe, expect, it } from 'bun:test'

import { toCallId, toThreadId } from '@dltech/atlas-core'
import { LogPort, type LogEntry } from '@dltech/atlas-observability'

import { storeTranscriptAttachments } from '../record-captures'
import { storePictures } from '../record-pictures'

const timers = {
  now: () => 0,
  random: () => 0,
  setTimeout: () => 0,
  clearTimeout: () => {},
}

class FailureLog extends LogPort {
  readonly errors: (string | undefined)[] = []

  record(entry: LogEntry): void {
    this.errors.push(entry.error)
  }
}

describe('record storage warnings', () => {
  it('keeps the capture error message verbatim', async () => {
    const log = new FailureLog()
    await storeTranscriptAttachments({
      body: { type: 'assistant-said', parts: [{ type: 'text', text: '![shot](shot.png)' }] },
      threadId: toThreadId('thread-1'),
      key: 'k',
      captures: {
        baseDirectoryOf: () => '/atlas/home',
        capture: () => Promise.reject(new TypeError('  blob is down\nretry  ')),
      },
      timers,
      log,
    })
    expect(log.errors).toEqual(['  blob is down\nretry  '])
  })

  it('keeps an empty inline picture error and stringifies a non-error URL rejection', async () => {
    const log = new FailureLog()
    await storePictures({
      body: {
        type: 'tool-result',
        callId: toCallId('call-1'),
        name: 'read',
        modelParts: [
          { type: 'image', bytes: { kind: 'inline', data: 'YQ==' }, mediaType: 'image/png' },
          {
            type: 'image',
            bytes: { kind: 'url', url: 'https://example.org/a.png' },
            mediaType: 'image/png',
          },
        ],
      },
      pictures: {
        store: () => Promise.reject(new Error()),
        storeUrl: () => Promise.reject({ message: 'offline' }),
      },
      timers,
      log,
    })
    expect(log.errors.sort()).toEqual(['', '[object Object]'])
  })
})
