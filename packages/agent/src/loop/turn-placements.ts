import {
  EUploadState,
  UPLOAD_PLACEMENT_KIND,
  placementFactOf,
  uploadPlacementsOf,
  type RunId,
  type SaidMediaFile,
  type SaidUpload,
  type ThreadId,
  type UploadPlacement,
} from '@dltech/atlas-core'
import { ESpan, spanWith, type TracePort } from '@dltech/atlas-observability'

import type { AgentRecordPort, ModelContextPort } from '../record/agent-record.port'
import type { SaidUploadsPort } from '../uploads/said-uploads.port'
import { filesOfInterruptedStep, type FilesInEvents } from './files-in-events'
import type { PauseSignal } from './pause-signal'
import { ETurnStatus, type TurnOutcome } from './turn-outcome'

type Placements = ReadonlyMap<string, UploadPlacement>

type FileSet = { uploads: readonly SaidUpload[]; mediaFiles: readonly SaidMediaFile[] }

type Placed = { ok: true; placements: Placements } | { ok: false; error: unknown }

type Batch = { files: number; expected: Placements; placed: Promise<Placed> }

export type TurnPlacementsArgs = {
  record: Pick<AgentRecordPort, 'factsOfKind' | 'appendFacts'>
  modelContext: ModelContextPort
  uploads: SaidUploadsPort
  trace?: TracePort | undefined
  threadId: ThreadId
  runId: RunId
  signal?: AbortSignal | undefined
  pause?: PauseSignal | undefined
}

const uniqueBy = <T>(items: readonly T[], keyOf: (item: T) => string): T[] => [
  ...new Map(items.map((item) => [keyOf(item), item])).values(),
]

const filesWhere = ({
  files,
  keep,
}: {
  files: FileSet
  keep: (fileId: string) => boolean
}): FileSet => ({
  uploads: uniqueBy(files.uploads, (upload) => upload.uploadId).filter((upload) =>
    keep(upload.uploadId),
  ),
  mediaFiles: uniqueBy(files.mediaFiles, (file) => file.hash).filter((file) => keep(file.hash)),
})

const countOf = (files: FileSet): number => files.uploads.length + files.mediaFiles.length

const readyCountOf = (placements: Placements): number =>
  [...placements.values()].filter((placement) => placement.state === EUploadState.Ready).length

export class TurnPlacements {
  private readonly cancel = new AbortController()
  private readonly signal: AbortSignal
  private batches: readonly Batch[] = []
  private prepared = false

  constructor(private readonly args: TurnPlacementsArgs) {
    this.signal =
      args.signal === undefined
        ? this.cancel.signal
        : AbortSignal.any([args.signal, this.cancel.signal])
  }

  async placementsOf(files: FilesInEvents): Promise<Placements> {
    this.prepared = true
    const { uploads } = this.args
    const { known, unplaced } = await this.sortedOut(files)
    if (countOf(unplaced) === 0) return known

    const expected = uploads.expectedPlacements(unplaced)
    const besideTheStep = (fileId: string): boolean =>
      files.current.has(fileId) && expected.get(fileId)?.state === EUploadState.Ready
    const beside = filesWhere({ files: unplaced, keep: besideTheStep })
    if (countOf(beside) > 0) {
      this.start({
        files: beside,
        current: files.current,
        expected: new Map([...expected].filter(([fileId]) => besideTheStep(fileId))),
      })
    }

    const before = filesWhere({ files: unplaced, keep: (fileId) => !besideTheStep(fileId) })
    if (countOf(before) === 0) return new Map([...known, ...this.expected()])
    const placed = await this.place({ files: before, current: files.current })
    await this.recordAll(placed)
    return new Map([...known, ...this.expected(), ...placed])
  }

  async readyForTools(): Promise<void> {
    const { modelContext, threadId } = this.args
    try {
      if (!this.prepared) {
        this.prepared = true
        const { events } = await modelContext.read({ threadId })
        const files = filesOfInterruptedStep({ events, threadId })
        const { unplaced } = await this.sortedOut(files)
        if (countOf(unplaced) > 0) {
          this.start({ files: unplaced, current: files.current, expected: new Map() })
        }
      }
      await this.settle({ yieldToPause: true })
    } catch (error) {
      if (!this.signal.aborted) throw error
    }
  }

  async readyForReply(): Promise<void> {
    await this.settle({ yieldToPause: false }).catch(() => undefined)
  }

  async close({ abandon }: { abandon: boolean }): Promise<void> {
    if (!abandon) await this.settle({ yieldToPause: true }).catch(() => undefined)
    this.cancel.abort()
  }

  private async sortedOut(files: FileSet): Promise<{ known: Placements; unplaced: FileSet }> {
    const { record, threadId } = this.args
    const recorded = uploadPlacementsOf(
      await record.factsOfKind({ threadId, kind: UPLOAD_PLACEMENT_KIND }),
    )
    const known = new Map([...recorded, ...this.expected()])
    return { known, unplaced: filesWhere({ files, keep: (fileId) => !known.has(fileId) }) }
  }

  private expected(): Placements {
    return new Map(this.batches.flatMap((batch) => [...batch.expected]))
  }

  private start(args: {
    files: FileSet
    current: ReadonlySet<string>
    expected: Placements
  }): void {
    const placed = this.place(args).then(
      (placements): Placed => ({ ok: true, placements }),
      (error: unknown): Placed => ({ ok: false, error }),
    )
    this.batches = [
      ...this.batches,
      { files: countOf(args.files), expected: args.expected, placed },
    ]
  }

  private place(args: { files: FileSet; current: ReadonlySet<string> }): Promise<Placements> {
    const { threadId, trace, uploads } = this.args
    return spanWith(trace, {
      name: ESpan.UploadsPlace,
      fields: { threadId, files: countOf(args.files) },
      run: async (span) => {
        const placements = await uploads.place({
          threadId,
          ...args.files,
          currentFileIds: args.current,
          signal: this.signal,
        })
        span.set({ fetched: readyCountOf(placements) })
        return placements
      },
    })
  }

  private async settle({ yieldToPause }: { yieldToPause: boolean }): Promise<void> {
    const waiting = this.batches
    if (waiting.length === 0) return
    const { threadId, trace } = this.args
    const settled = await spanWith(trace, {
      name: ESpan.UploadsWait,
      fields: { threadId, files: waiting.reduce((total, batch) => total + batch.files, 0) },
      run: () => {
        const placed = Promise.all(waiting.map((batch) => batch.placed))
        return yieldToPause ? this.unlessPaused(placed) : placed
      },
    })
    if (settled === undefined || (yieldToPause && this.args.pause?.paused === true)) return
    this.batches = []
    for (const placed of settled) if (placed.ok) await this.recordAll(placed.placements)
    for (const placed of settled) if (!placed.ok) throw placed.error
  }

  private async unlessPaused<T>(work: Promise<T>): Promise<T | undefined> {
    const { pause } = this.args
    if (pause === undefined) return work
    if (pause.paused) return undefined
    const paused = Promise.withResolvers<undefined>()
    const stopListening = pause.onPause(() => paused.resolve(undefined))
    try {
      return await Promise.race([work, paused.promise])
    } finally {
      stopListening()
    }
  }

  private async recordAll(placements: Placements): Promise<void> {
    const { record, threadId, runId } = this.args
    await record.appendFacts({
      threadId,
      runId,
      facts: [...placements].map(([fileId, placement]) => placementFactOf({ fileId, placement })),
    })
  }
}

export async function withTurnPlacements(
  args: Omit<TurnPlacementsArgs, 'uploads'> & { uploads: SaidUploadsPort | undefined },
  run: (placements: TurnPlacements | undefined) => Promise<TurnOutcome>,
): Promise<TurnOutcome> {
  const { uploads } = args
  if (uploads === undefined) return run(undefined)
  const placements = new TurnPlacements({ ...args, uploads })
  let abandon = true
  try {
    const outcome = await run(placements)
    abandon = outcome.status === ETurnStatus.HandoffPaused || args.signal?.aborted === true
    return outcome
  } finally {
    await placements.close({ abandon })
  }
}
