import type { SaidMediaFile, SaidUpload, ThreadId, UploadPlacement } from '@dltech/atlas-core'

export abstract class SaidUploadsPort {
  abstract place(args: {
    threadId: ThreadId
    uploads: readonly SaidUpload[]
    mediaFiles?: readonly SaidMediaFile[] | undefined
    currentFileIds?: ReadonlySet<string> | undefined
    signal?: AbortSignal | undefined
  }): Promise<ReadonlyMap<string, UploadPlacement>>

  /** Where `place` will put each file. The step waits for a file this does not name as ready. */
  expectedPlacements(_args: {
    uploads: readonly SaidUpload[]
    mediaFiles?: readonly SaidMediaFile[] | undefined
  }): ReadonlyMap<string, UploadPlacement> {
    return new Map()
  }
}
