import { describe, expect, it } from 'bun:test'

import { ELane, toCallId, type RecordEventBody } from '@dltech/atlas-core'

import { FollowRig, said, THREAD } from './follow-rig'

const PAGE_TEXT = 'the whole page the agent fetched'
const PDF_BYTES = 'JVBERi0xLjcN'

const FETCHED: RecordEventBody = {
  type: 'tool-result',
  callId: toCallId('call-fetch'),
  name: 'web_fetch',
  output: { url: 'https://example.com', text: PAGE_TEXT },
  modelText: PAGE_TEXT,
  envelopeLane: ELane.Untrusted,
  envelopeSource: 'https://example.com',
  envelopeBody: PAGE_TEXT,
}

const READ_PDF: RecordEventBody = {
  type: 'tool-result',
  callId: toCallId('call-read'),
  name: 'read',
  output: { path: 'spec.pdf' },
  modelText: 'spec.pdf',
  modelParts: [
    { type: 'text', text: 'spec.pdf' },
    { type: 'file', data: PDF_BYTES, mediaType: 'application/pdf', filename: 'spec.pdf' },
  ],
}

describe('the model-only copies of a tool result', () => {
  const catchUp = async (bodies: readonly RecordEventBody[]) => {
    const rig = new FollowRig()
    try {
      await rig.seed({ events: 0 })
      await rig.append(bodies)
      await rig.subscribe({ session: rig.open() })
      await rig.untilSeq(bodies.length)
      await rig.settled()
      const stored = await rig.plane.readEventCursor({ threadId: THREAD, seq: bodies.length })
      if (stored === undefined) throw new Error('missing cursor')
      return { events: rig.frames('events').flatMap((frame) => frame.events), rig, stored }
    } finally {
      rig.dispose()
    }
  }

  it('leaves the envelope body out and keeps what a client shows', async () => {
    const { events } = await catchUp([FETCHED])

    expect(JSON.parse(JSON.stringify(events[0]))).not.toHaveProperty('envelopeBody')
    expect(events[0]).toMatchObject({
      output: { url: 'https://example.com', text: PAGE_TEXT },
      modelText: PAGE_TEXT,
      envelopeLane: ELane.Untrusted,
      envelopeSource: 'https://example.com',
    })
  })

  it('leaves the bytes of a read file out and keeps its name and type', async () => {
    const { events } = await catchUp([READ_PDF])

    expect(JSON.stringify(events)).not.toContain(PDF_BYTES)
    expect(events[0]).toMatchObject({
      modelParts: [
        { type: 'text', text: 'spec.pdf' },
        { type: 'file', data: '', mediaType: 'application/pdf', filename: 'spec.pdf' },
      ],
    })
  })

  it('still hands the client the cursor of the stored event', async () => {
    const { rig, stored } = await catchUp([said('fetch it'), FETCHED])

    expect(rig.frames('events').at(-1)?.cursor).toEqual({ seq: 2, hash: stored.hash })
  })
})
