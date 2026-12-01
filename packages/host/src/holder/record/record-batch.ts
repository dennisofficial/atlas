import type { RecordEventBody, RunId } from '@dltech/atlas-core'
import type { BlobWrite } from '@dltech/atlas-control'

import { abortedOnHandoff, toRecordBody, type AppendBody } from './append-drafts'
import type { DaemonAck } from './append-retry'
import { prepareDraft } from './record-commit'
import { spillForAppend } from './record-spill'
import { storePictures } from './record-pictures'
import { storeTranscriptAttachments } from './record-captures'
import { currentDirectoryOf, directoryAfter } from './record-directory'
import type { RecordCache } from './record-cache'
import type { SessionRecordArgs } from './record-adapter'

export const BLOB_SPILL_BYTES = 256 * 1024

export const prepareBatch = async (batch: {
  drafts: readonly AppendBody[]
  runId: RunId
  cache: RecordCache
  args: SessionRecordArgs
  draining: boolean
}): Promise<{
  bodies: RecordEventBody[]
  blobs: BlobWrite[]
  resolved: Map<string, unknown>
  ackDaemons: DaemonAck[]
}> => {
  const { args } = batch
  const bodies: RecordEventBody[] = []
  const blobs: BlobWrite[] = []
  const resolved = new Map<string, unknown>()
  const ackDaemons: DaemonAck[] = []
  let directory = currentDirectoryOf({
    state: batch.cache.loopState(),
    launchDirectory: args.captures?.baseDirectoryOf(args.threadId),
  })
  for (const raw of batch.drafts) {
    const draft = await prepareDraft(
      { cache: batch.cache, daemonTools: args.daemonTools, remoteCalls: args.remoteCalls },
      abortedOnHandoff(raw, batch.draining),
    )
    if (draft === undefined) continue
    const body = await storePictures({
      body: toRecordBody(draft),
      pictures: args.pictures,
      timers: args.timers,
      ...(args.log === undefined ? {} : { log: args.log }),
    })
    const captured = await storeTranscriptAttachments({
      body,
      captures: args.captures,
      ...(directory === undefined ? {} : { baseDirectory: directory }),
      key: `${args.threadId}:${batch.cache.currentHead().seq + bodies.length + 1}`,
      threadId: args.threadId,
      timers: args.timers,
      ...(args.log === undefined ? {} : { log: args.log }),
    })
    const spilled = spillForAppend({
      body: captured,
      thresholdBytes: args.blobSpillBytes ?? BLOB_SPILL_BYTES,
      ...(args.log === undefined ? {} : { log: args.log }),
    })
    bodies.push(spilled.body)
    blobs.push(...spilled.blobs)
    for (const [hash, value] of spilled.resolved) resolved.set(hash, value)
    if (draft.type === 'tool-result') {
      ackDaemons.push({ callId: draft.callId, name: draft.name, runId: batch.runId })
    }
    directory = directoryAfter({ directory, drafts: [draft] })
  }
  return { bodies, blobs, resolved, ackDaemons }
}
