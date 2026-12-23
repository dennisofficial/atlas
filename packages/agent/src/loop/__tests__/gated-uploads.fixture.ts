import {
  EUploadState,
  type SaidMediaFile,
  type SaidUpload,
  type ThreadId,
  type UploadPlacement,
} from '@dltech/atlas-core'

import { THREAD, rigOf, type Rig } from '../../__tests__/exit-fixture'
import { FakeTool, type ScriptedModelStep } from '../../testing'
import { SaidUploadsPort } from '../../uploads/said-uploads.port'
import type { PauseSignal } from '../pause-signal'
import type { TurnDeps } from '../turn-deps'

const UPLOAD_ID = '0b9f3c1e-5d2a-4c8e-9a41-7e6d2f8b1a30'

export const PLACED = `/atlas/home/uploads/${UPLOAD_ID}/a.sh`
export const READY: UploadPlacement = { state: EUploadState.Ready, path: PLACED }

export const UPLOAD: SaidUpload = {
  uploadId: UPLOAD_ID,
  pathname: `composer-uploads/user-1/${UPLOAD_ID}/a.sh`,
  name: 'a.sh',
  size: 5,
  mediaType: 'text/x-shellscript',
}

type Files = {
  uploads: readonly SaidUpload[]
  mediaFiles?: readonly SaidMediaFile[] | undefined
}

type PlaceArgs = Files & {
  threadId: ThreadId
  currentFileIds?: ReadonlySet<string> | undefined
  signal?: AbortSignal | undefined
}

export class GatedUploads extends SaidUploadsPort {
  calls = 0
  aborted = 0
  private readonly gate = Promise.withResolvers<UploadPlacement>()

  constructor(private readonly args: { namesPaths: boolean } = { namesPaths: true }) {
    super()
  }

  arrive(placement: UploadPlacement = READY): void {
    this.gate.resolve(placement)
  }

  fail(error: Error): void {
    this.gate.reject(error)
  }

  override expectedPlacements(files: Files): ReadonlyMap<string, UploadPlacement> {
    if (!this.args.namesPaths) return new Map()
    return new Map(files.uploads.map((upload) => [upload.uploadId, READY]))
  }

  async place(args: PlaceArgs): Promise<ReadonlyMap<string, UploadPlacement>> {
    this.calls += 1
    const stopped = Promise.withResolvers<never>()
    args.signal?.addEventListener('abort', () => {
      this.aborted += 1
      stopped.reject(new Error('cancelled'))
    })
    try {
      const placement = await Promise.race([this.gate.promise, stopped.promise])
      return new Map(args.uploads.map((upload) => [upload.uploadId, placement]))
    } catch (error) {
      const current = args.uploads.some((upload) => args.currentFileIds?.has(upload.uploadId))
      if (current || args.signal?.aborted === true) throw error
      return new Map()
    }
  }
}

export const ticks = async (): Promise<void> => {
  for (let turn = 0; turn < 50; turn += 1) await Promise.resolve()
  await Bun.sleep(5)
}

export const readCall = (callId: string) => ({ callId, name: 'read', input: {} })

export const filesRig = (args: {
  uploads: SaidUploadsPort
  script: readonly ScriptedModelStep[]
  overrides?: Partial<TurnDeps>
}): Rig & { read: FakeTool } => {
  const read = new FakeTool('read', 'contents')
  const rig = rigOf({
    script: args.script,
    tools: [read],
    overrides: { uploads: args.uploads, ...args.overrides },
  })
  return { ...rig, read }
}

export const say = (rig: Rig, extra: { signal?: AbortSignal; pause?: PauseSignal } = {}) =>
  rig.runner.say({ threadId: THREAD, text: 'run a.sh', uploads: [UPLOAD], ...extra })
