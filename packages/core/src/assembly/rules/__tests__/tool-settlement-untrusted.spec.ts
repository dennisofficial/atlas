import { describe, expect, it } from 'bun:test'

import { ELane, systemNotice, untrustedEnvelope } from '../../../context/envelope'
import { toCallId } from '../../../events/ids'
import { contextFor, log } from '../../__tests__/log-fixture'
import type { Assembled } from '../../assembled'
import { messagesFromEvents } from '../messages-from-events'

const empty: Assembled = { system: [], messages: [] }

type StoredText = {
  modelText: string
  envelopeLane?: ELane
  envelopeSource?: string
  envelopeBody?: string
}

const valueOf = (event: StoredText): unknown => {
  const events = log([
    { type: 'tool-called', callId: toCallId('call-1'), name: 'bash', input: {}, ordinal: 0 },
    { type: 'tool-result', callId: toCallId('call-1'), name: 'bash', output: 'x', ...event },
  ])
  const content = messagesFromEvents()(empty, contextFor({ events })).messages[1]?.message
    .content[0]
  return content?.type === 'tool-result' ? content.output : undefined
}

type StoredFailure = {
  error: { message: string }
  envelopeLane?: ELane
  envelopeSource?: string
  envelopeBody?: string
}

const failureValueOf = (event: StoredFailure): unknown => {
  const events = log([
    { type: 'tool-called', callId: toCallId('call-1'), name: 'browser', input: {}, ordinal: 0 },
    { type: 'tool-result', callId: toCallId('call-1'), name: 'browser', ...event },
  ])
  const content = messagesFromEvents()(empty, contextFor({ events })).messages[1]?.message
    .content[0]
  return content?.type === 'tool-result' ? content.output : undefined
}

const wrapped = (source: string, body: string): string => untrustedEnvelope({ source, body })

describe('a stored plain body assembles to the same envelope text it was built from', () => {
  it('wraps a bash output that stands alone', () => {
    const body = 'hello\ntrouble'
    const legacy: StoredText = { modelText: wrapped('bash', body) }
    const now: StoredText = {
      modelText: body,
      envelopeLane: ELane.Untrusted,
      envelopeSource: 'bash',
      envelopeBody: body,
    }

    expect(valueOf(now)).toEqual(valueOf(legacy))
    expect(valueOf(now)).toEqual({ type: 'text', value: wrapped('bash', body) })
  })

  it('wraps the bash output that precedes the exit-code prose, leaving the prose bare', () => {
    const body = 'partial'
    const legacy: StoredText = { modelText: `${wrapped('bash', body)}\n\nExit code: 3` }
    const now: StoredText = {
      modelText: `${body}\n\nExit code: 3`,
      envelopeLane: ELane.Untrusted,
      envelopeSource: 'bash',
      envelopeBody: body,
    }

    expect(valueOf(now)).toEqual(valueOf(legacy))
    expect(valueOf(now)).toEqual({
      type: 'text',
      value: `${wrapped('bash', body)}\n\nExit code: 3`,
    })
  })

  it('wraps the body that follows a heading on a fetched page', () => {
    const body = 'the body'
    const legacy: StoredText = { modelText: `Title: A Title\n\n${wrapped('https://x/', body)}` }
    const now: StoredText = {
      modelText: `Title: A Title\n\n${body}`,
      envelopeLane: ELane.Untrusted,
      envelopeSource: 'https://x/',
      envelopeBody: body,
    }

    expect(valueOf(now)).toEqual(valueOf(legacy))
    expect(valueOf(now)).toEqual({
      type: 'text',
      value: `Title: A Title\n\n${wrapped('https://x/', body)}`,
    })
  })

  it('wraps a lone search result body with no surrounding text', () => {
    const body = '1. Atlas\n   https://example.com/atlas'
    const legacy: StoredText = { modelText: wrapped('jina search: atlas', body) }
    const now: StoredText = {
      modelText: body,
      envelopeLane: ELane.Untrusted,
      envelopeSource: 'jina search: atlas',
      envelopeBody: body,
    }

    expect(valueOf(now)).toEqual(valueOf(legacy))
  })

  it('wraps an empty body that sits inside a heading, keeping the heading bare', () => {
    const legacy: StoredText = { modelText: `Title: Empty\n\n${wrapped('https://x/', '')}` }
    const now: StoredText = {
      modelText: 'Title: Empty\n\n',
      envelopeLane: ELane.Untrusted,
      envelopeSource: 'https://x/',
      envelopeBody: '',
    }

    expect(valueOf(now)).toEqual(valueOf(legacy))
  })

  it('wraps a reconcile notice that follows the remembered line in its own lane', () => {
    const remembered = 'Remembered one (global, revision 1).'
    const content = 'The memory index is near its advisory limit.'
    const notice = systemNotice({ kind: 'memory-reconcile', content })
    const legacy: StoredText = { modelText: `${remembered}\n\n${notice}` }
    const now: StoredText = {
      modelText: `${remembered}\n\n${content}`,
      envelopeLane: ELane.Notice,
      envelopeSource: 'memory-reconcile',
      envelopeBody: content,
    }

    expect(valueOf(now)).toEqual(valueOf(legacy))
    expect(valueOf(now)).toEqual({ type: 'text', value: `${remembered}\n\n${notice}` })
  })

  it('leaves a legacy row that already carries the envelope untouched, without wrapping twice', () => {
    const body = 'old output'
    const stored: StoredText = { modelText: `${wrapped('bash', body)}\n\nExit code: 2` }

    expect(valueOf(stored)).toEqual({
      type: 'text',
      value: `${wrapped('bash', body)}\n\nExit code: 2`,
    })
  })
})

describe('a failed tool result wraps the page text it carries', () => {
  it('wraps the failure body that sits inside the reason', () => {
    const body = 'Ref e9 is covered by another element'
    const output = failureValueOf({
      error: { message: `The browser action failed, quoted as data: ${body}` },
      envelopeLane: ELane.Untrusted,
      envelopeSource: 'browser click',
      envelopeBody: body,
    })

    expect(output).toEqual({
      type: 'error-text',
      value: `The browser action failed, quoted as data: ${wrapped('browser click', body)}`,
    })
  })

  it('appends the envelope when the reason does not repeat the body', () => {
    const output = failureValueOf({
      error: { message: 'The browser action failed' },
      envelopeLane: ELane.Untrusted,
      envelopeSource: 'browser click',
      envelopeBody: 'the page text',
    })

    expect(output).toEqual({
      type: 'error-text',
      value: `The browser action failed\n${wrapped('browser click', 'the page text')}`,
    })
  })

  it('keeps a failure with no envelope bare', () => {
    const output = failureValueOf({ error: { message: 'Supply a ref from the snapshot.' } })

    expect(output).toEqual({ type: 'error-text', value: 'Supply a ref from the snapshot.' })
  })
})
