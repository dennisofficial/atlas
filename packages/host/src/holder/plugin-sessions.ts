import { createHash, randomUUID } from 'node:crypto'

import type { ControlPlane, ControlSessionDigest } from '@dltech/atlas-control'
import { refKey, toThreadId, type ThreadId } from '@dltech/atlas-core'
import type { PodSessions, SessionBrief, SessionProject } from '@dltech/atlas-plugin-sdk'

import type { ParkArchivedPod } from './park-archived'
import type { RoleModelChoice } from './ports'
import type { HostStepPort } from './record/host-step'

const uuidOf = (seed: string): string => {
  const bytes = createHash('sha256').update(seed).digest().subarray(0, 16)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const derivedIdsOf = (args: {
  spawnerSessionId: string
  threadId: ThreadId
  stepKey: string
}): { sessionId: string; mainThreadId: string } => {
  const seed = [args.spawnerSessionId, args.threadId, args.stepKey].join(':')
  return { sessionId: uuidOf(`${seed}:session`), mainThreadId: uuidOf(`${seed}:thread`) }
}

const projectLookupOf =
  (names: ReadonlyMap<string, string>) =>
  (projectId: string | null): SessionProject | null =>
    projectId === null ? null : { projectId, name: names.get(projectId) ?? null }

const briefOf = (args: {
  row: ControlSessionDigest
  projectOf: (projectId: string | null) => SessionProject | null
  current: boolean
}): SessionBrief => ({
  sessionId: args.row.sessionId,
  title: args.row.title,
  project: args.projectOf(args.row.projectId),
  spawnedBy: args.row.spawnedBySessionId,
  nested: args.row.nested,
  archivedAt: args.row.archivedAt,
  current: args.current,
  status: args.row.view?.status ?? null,
})

export const podSessionsOf = (args: {
  plane: ControlPlane
  sessionId: string
  model: () => RoleModelChoice
  threadId?: ThreadId | undefined
  step?: HostStepPort | undefined
  onFallback?: ((args: { agentId: ThreadId; model: RoleModelChoice }) => Promise<void>) | undefined
  parkArchived?: ParkArchivedPod | undefined
}): PodSessions => ({
  spawn: async ({ title, brief, nested, files, projectId }) => {
    const model = args.model()
    const step = await args.step?.({
      op: 'sessions.spawn',
      input: { title, brief, nested, files, ...(projectId === undefined ? {} : { projectId }) },
    })
    const ids =
      step === undefined || args.threadId === undefined
        ? { sessionId: randomUUID(), mainThreadId: randomUUID() }
        : derivedIdsOf({
            spawnerSessionId: args.sessionId,
            threadId: args.threadId,
            stepKey: step.key,
          })
    const spawned = await args.plane.spawnPeer({
      spawnerSessionId: args.sessionId,
      sessionId: ids.sessionId,
      mainThreadId: ids.mainThreadId,
      modelRef: refKey(model.ref),
      modelEffort: model.effort,
      modelFast: model.fast,
      title,
      brief,
      nested,
      ...(files === undefined ? {} : { files }),
      ...(projectId === undefined ? {} : { projectId }),
    })
    if ('refused' in spawned) throw new Error(spawned.refused)
    if (model.unavailable !== undefined) {
      await args.onFallback?.({ agentId: toThreadId(ids.mainThreadId), model })
    }
    return ids
  },
  archive: async ({ sessionId }) => {
    const archived = await args.plane.archiveSpawned({ fromSessionId: args.sessionId, sessionId })
    if ('refused' in archived) return { refused: archived.refused }
    if (!archived.already) {
      await args.parkArchived?.({ sessionId })
      for (const descendantId of archived.descendants)
        await args.parkArchived?.({ sessionId: descendantId })
    }
    return { archived: true, already: archived.already, title: archived.title }
  },
  rename: async ({ title }) => {
    await args.plane.renameSession({ sessionId: args.sessionId, title })
  },
  list: async ({ allProjects, includeArchived }) => {
    const roster = await args.plane.sessionsOf({
      sessionId: args.sessionId,
      allProjects,
      includeArchived,
    })
    const projectOf = projectLookupOf(roster.projectNames)
    return {
      project: projectOf(roster.projectId),
      projects: [...roster.projectNames].map(([projectId, name]) => ({ projectId, name })),
      sessions: roster.sessions.map((row) =>
        briefOf({ row, projectOf, current: row.sessionId === args.sessionId }),
      ),
    }
  },
  teammates: async () => {
    const roster = await args.plane.sessionsOf({ sessionId: args.sessionId })
    const projectOf = projectLookupOf(roster.projectNames)
    return roster.sessions
      .filter((row) => row.spawnedBySessionId === args.sessionId && row.nested)
      .map((row) => briefOf({ row, projectOf, current: false }))
  },
})
