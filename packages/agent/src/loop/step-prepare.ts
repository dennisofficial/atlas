import {
  assemble,
  ERunFailureKind,
  attachmentsOf,
  exchangeFaults,
  mediaFilesOf,
  resolveMediaUrls,
  UPLOAD_PLACEMENT_KIND,
  uploadPlacementsOf,
  uploadsOf,
  type AssemblyTrace,
  type MediaUrlResolver,
  type Assembled,
  type AssemblyPipeline,
  type Event,
  type EventOfType,
  type ImageCapabilities,
  type ModelPort,
  type ProviderIdentity,
  type RuleContext,
  type RunId,
  type SaidMediaFile,
  type SaidUpload,
  type ThreadId,
  type UploadPlacement,
} from '@dltech/atlas-core'

import { ESpan, spanWith, type TracePort } from '@dltech/atlas-observability'

import type { HookChain } from '../hooks/registry'
import type { AgentRecordPort, ModelContextPort } from '../record/agent-record.port'
import type { SaidUploadsPort } from '../uploads/said-uploads.port'
import { Laps } from '../trace/laps'
import { TurnFault } from '../model/turn-fault'
import { placeUnplacedFiles } from './place-unplaced-files'
import { faultReport } from './turn-faults'
import type { TrackedTurnDeps } from './tracked-turn-deps'

export type PreparedFailure = { kind: 'exchange'; message: string; cause: unknown }

export type PreparedStep = { ok: true; assembled: Assembled } | ({ ok: false } & PreparedFailure)

export function preparedFailureMessage(failure: PreparedFailure): {
  message: string
  cause: unknown
} {
  return {
    message: failure.message,
    cause: new TurnFault({
      kind: ERunFailureKind.ExchangeFault,
      message: failure.message,
      detail: failure.cause,
    }),
  }
}

export type StepPrepareDeps = {
  record: Pick<AgentRecordPort, 'factsOfKind' | 'appendFacts'>
  modelContext: ModelContextPort
  model: ModelPort
  assembly: AssemblyPipeline
  hooks: HookChain | undefined
  uploads: SaidUploadsPort | undefined
  mediaUrls?: MediaUrlResolver | undefined
  trace?: TracePort | undefined
}

export type ContextAssemblyDeps = Pick<
  StepPrepareDeps,
  'record' | 'modelContext' | 'assembly' | 'uploads' | 'mediaUrls' | 'trace'
>

export const stepPrepareDepsOf = (deps: TrackedTurnDeps): StepPrepareDeps => ({
  record: deps.record,
  modelContext: deps.modelContext,
  model: deps.model,
  assembly: deps.assembly,
  hooks: deps.hooks,
  uploads: deps.uploads,
  mediaUrls: deps.mediaUrls,
  trace: deps.trace,
})

type FilesInEvents = {
  uploads: SaidUpload[]
  mediaFiles: SaidMediaFile[]
  current: Set<string>
}

const carriesFiles = (
  event: Event,
): event is EventOfType<'user-said'> | EventOfType<'agent-reported'> =>
  event.type === 'user-said' || event.type === 'agent-reported'

function filesInEvents({
  events,
  threadId,
}: {
  events: readonly Event[]
  threadId: ThreadId
}): FilesInEvents {
  const uploads: SaidUpload[] = []
  const mediaFiles: SaidMediaFile[] = []
  const seenMedia = new Set<string>()
  let current = new Set<string>()
  for (const event of events) {
    if (event.threadId !== threadId) continue
    if (event.type === 'assistant-said') current = new Set()
    if (!carriesFiles(event)) continue
    const attachments = attachmentsOf(event)
    for (const file of mediaFilesOf(attachments)) {
      if (!seenMedia.has(file.hash)) mediaFiles.push(file)
      seenMedia.add(file.hash)
      current.add(file.hash)
    }
    const found = uploadsOf(attachments)
    uploads.push(...found)
    for (const upload of found) current.add(upload.uploadId)
  }
  return { uploads, mediaFiles, current }
}

type StepPrepareArgs = {
  threadId: ThreadId
  runId: RunId
  step: number
  previous: Assembled | undefined
  signal: AbortSignal
}

export function prepareStepAssembly(
  deps: StepPrepareDeps,
  args: StepPrepareArgs,
): Promise<PreparedStep> {
  return spanWith(deps.trace, {
    name: ESpan.ContextPrepare,
    fields: { threadId: args.threadId, step: args.step },
    run: async (span) => {
      const laps = new Laps()
      try {
        return await assembleStep({ deps, args, laps })
      } finally {
        span.set({ timings: laps.timings() })
      }
    },
  })
}

async function placementsForContext(args: {
  deps: ContextAssemblyDeps
  threadId: ThreadId
  files: FilesInEvents
  place: { runId: RunId; signal: AbortSignal } | undefined
}): Promise<ReadonlyMap<string, UploadPlacement> | undefined> {
  const { deps, files, place, threadId } = args
  if (files.uploads.length === 0 && files.mediaFiles.length === 0) return undefined
  const { uploads } = deps
  if (uploads === undefined || place === undefined) {
    const known = uploadPlacementsOf(
      await deps.record.factsOfKind({ threadId, kind: UPLOAD_PLACEMENT_KIND }),
    )
    return known.size === 0 ? undefined : known
  }
  const placements = await placeUnplacedFiles(
    {
      record: deps.record,
      uploads,
      ...(deps.trace === undefined ? {} : { trace: deps.trace }),
    },
    {
      threadId,
      runId: place.runId,
      uploads: files.uploads,
      mediaFiles: files.mediaFiles,
      currentFileIds: files.current,
      signal: place.signal,
    },
  )
  return placements.size === 0 ? undefined : placements
}

export type ContextAssembly = { assembled: Assembled; trace: AssemblyTrace }

export type ContextAssemblyArgs = {
  threadId: ThreadId
  step: number
  provider: ProviderIdentity
  imageCapabilities?: ImageCapabilities | undefined
  previous?: Assembled | undefined
  place?: { runId: RunId; signal: AbortSignal } | undefined
  laps?: Laps | undefined
  beforeAnnotators?: ((assembled: Assembled) => Assembled) | undefined
}

export async function assembleContext(
  deps: ContextAssemblyDeps,
  args: ContextAssemblyArgs,
): Promise<ContextAssembly> {
  const laps = args.laps ?? new Laps()
  const projection = await laps.time('read', () =>
    deps.modelContext.read({ threadId: args.threadId }),
  )
  const { events } = projection
  const files = laps.measure('files', () => filesInEvents({ events, threadId: args.threadId }))
  const placements = await laps.time('placements', () =>
    placementsForContext({ deps, threadId: args.threadId, files, place: args.place }),
  )

  const resolver = deps.mediaUrls
  const mediaUrls =
    resolver === undefined
      ? undefined
      : await laps.time('mediaUrls', () =>
          resolveMediaUrls({
            attachments: events.flatMap((event) =>
              carriesFiles(event) ? attachmentsOf(event) : [],
            ),
            threadId: args.threadId,
            resolver,
            ...(placements === undefined ? {} : { placements }),
          }),
        )

  const ctx: RuleContext = {
    ...projection,
    threadId: args.threadId,
    step: args.step,
    provider: args.provider,
    imageCapabilities: args.imageCapabilities,
    ...(mediaUrls === undefined ? {} : { mediaUrls }),
    ...(placements === undefined ? {} : { uploads: placements }),
    ...(args.previous === undefined ? {} : { previous: args.previous }),
  }

  return laps.measure('assemble', () =>
    assemble({
      rules: deps.assembly.rules,
      annotators: deps.assembly.annotators,
      ctx,
      measure: laps.measure,
      ...(args.beforeAnnotators === undefined ? {} : { beforeAnnotators: args.beforeAnnotators }),
    }),
  )
}

async function assembleStep({
  deps,
  args,
  laps,
}: {
  deps: StepPrepareDeps
  args: StepPrepareArgs
  laps: Laps
}): Promise<PreparedStep> {
  const { assembled: projected, trace } = await assembleContext(deps, {
    threadId: args.threadId,
    step: args.step,
    provider: deps.model.identity,
    imageCapabilities: deps.model.traits?.().image,
    ...(args.previous === undefined ? {} : { previous: args.previous }),
    place: { runId: args.runId, signal: args.signal },
    laps,
  })

  const assembled = await laps.time(
    'beforeStep',
    async () =>
      (await deps.hooks?.beforeStep({ assembled: projected, trace, signal: args.signal })) ??
      projected,
  )

  const faults = exchangeFaults(assembled)
  if (faults.length > 0) {
    return { ok: false, kind: 'exchange', message: faultReport(faults), cause: faults }
  }

  return { ok: true, assembled }
}
