import { describe, expect, it } from 'bun:test'

import {
  EAttachmentStore,
  EUploadState,
  type Attachment,
  type EventDraft,
  type MediaUrlResolver,
  type SaidMediaFile,
  type SaidUpload,
  type ThreadId,
  type UploadPlacement,
} from '@dltech/atlas-core'

import { THREAD, rigOf } from '../../__tests__/exit-fixture'
import { SaidUploadsPort } from '../../uploads/said-uploads.port'

const UPLOAD_ID = '0b9f3c1e-5d2a-4c8e-9a41-7e6d2f8b1a30'
const PLACED = `/atlas/home/uploads/${UPLOAD_ID}/spec.png`

const SENT: Attachment = {
  id: UPLOAD_ID,
  name: 'spec.png',
  mediaType: 'image/png',
  size: 68,
  content: {
    store: EAttachmentStore.Upload,
    uploadId: UPLOAD_ID,
    pathname: `composer-uploads/user-1/${UPLOAD_ID}/spec.png`,
  },
  image: { width: 1, height: 1 },
}

const report: EventDraft = {
  type: 'agent-reported',
  agentId: THREAD,
  agentType: 'builder',
  intent: 'send the drawing',
  prose: 'here is the drawing',
  attachments: [SENT],
}

type PlaceCall = { uploads: string[]; current: string[] }

class CountingUploads extends SaidUploadsPort {
  readonly calls: PlaceCall[] = []

  constructor(private readonly placement: UploadPlacement) {
    super()
  }

  async place(args: {
    threadId: ThreadId
    uploads: readonly SaidUpload[]
    mediaFiles?: readonly SaidMediaFile[] | undefined
    currentFileIds?: ReadonlySet<string> | undefined
  }): Promise<ReadonlyMap<string, UploadPlacement>> {
    this.calls.push({
      uploads: args.uploads.map((upload) => upload.uploadId),
      current: [...(args.currentFileIds ?? [])],
    })
    return new Map(args.uploads.map((upload) => [upload.uploadId, this.placement] as const))
  }
}

const urlSpy = (): { mediaUrls: MediaUrlResolver; asked: string[] } => {
  const asked: string[] = []
  return {
    asked,
    mediaUrls: {
      async urlOf({ ref }) {
        const fileId = 'hash' in ref ? ref.hash : ref.uploadId
        asked.push(fileId)
        return `https://media.test/${fileId}`
      },
    },
  }
}

const requestText = (rig: ReturnType<typeof rigOf>): string =>
  JSON.stringify(rig.model.requests.at(-1)?.assembled)

describe('a file an agent report carries', () => {
  it('is placed and named at its path, like a file the operator sent', async () => {
    const uploads = new CountingUploads({ state: EUploadState.Ready, path: PLACED })
    const rig = rigOf({ script: [{ text: 'got it' }], overrides: { uploads } })

    rig.intake.enqueue({ drafts: [report] })
    await rig.runner.say({ threadId: THREAD, text: 'carry on' })

    expect(uploads.calls).toHaveLength(1)
    expect(uploads.calls[0]?.uploads).toEqual([UPLOAD_ID])
    expect(uploads.calls[0]?.current).toEqual([UPLOAD_ID])
    expect(requestText(rig)).toContain(PLACED)
    expect(requestText(rig)).toContain('The sender attached these files:')
  })

  it('asks for the url of a picture it carries', async () => {
    const spy = urlSpy()
    const rig = rigOf({ script: [{ text: 'ok' }], overrides: { mediaUrls: spy.mediaUrls } })

    rig.intake.enqueue({ drafts: [report] })
    await rig.runner.say({ threadId: THREAD, text: 'carry on' })

    expect(spy.asked).toContain(UPLOAD_ID)
  })
})
