import { basename, dirname } from 'node:path'

import { EContextSlot, toThreadId, type Assembled, type RecordEvent } from '@dltech/atlas-core'
import {
  type PluginPodContext,
  EMPTY_CREW,
  EMPTY_ANALYTICS,
  EMPTY_CLASSIFIER,
  EMPTY_MCP_CONTROL,
  EMPTY_ROUTINES,
  EMPTY_BACKLOG,
  EMPTY_SESSIONS,
  EMPTY_ARTIFACTS,
  EMPTY_SUBSCRIPTIONS,
  EMPTY_WORKTREES,
  EMPTY_POD_RESOURCES,
  UNVERSIONED_SETTINGS,
  EMPTY_MESSAGES,
  hostViewsOf,
} from '@dltech/atlas-plugin-sdk'
import { podLogOf } from '@dltech/atlas-plugin-sdk/testing'
import {
  ECallStatus,
  type CallOp,
  type CallResult,
  type DaemonEvent,
  type DaemonEventFrame,
} from '@dltech/atlas-protocol'

import { skillsCoreSlots } from '../../core'
import { skillsPodOf } from '..'
import type {
  CloudSkillBody,
  CloudSkillEntry,
  CloudSkillSource,
  CloudSkillText,
  CloudSkillWriter,
} from '../port'

const VIEWS = hostViewsOf({ hostViews: skillsCoreSlots.hostViews, resources: [] })

export type FakeNode =
  | { kind: 'file'; text: string }
  | { kind: 'dir' }
  | { kind: 'link'; target: string }

const ok = (op: string, value: unknown): CallResult =>
  ({ status: ECallStatus.Ok, op, value }) as CallResult

const failed = (op: string, message: string): CallResult =>
  ({ status: ECallStatus.Failed, op, error: { code: 'not-found', message } }) as CallResult

export const fakeDaemon = (nodes: Record<string, FakeNode>) => {
  const calls: CallOp[] = []
  const watchers = new Set<(frame: DaemonEventFrame) => void>()
  const events: RecordEvent[] = []

  const targetOf = (path: string): string | undefined => {
    const seen = new Set<string>()
    let current: string | undefined = path
    while (current !== undefined && !seen.has(current)) {
      seen.add(current)
      const node: FakeNode | undefined = nodes[current]
      if (node === undefined) return undefined
      if (node.kind !== 'link') return current
      current = node.target
    }
    return undefined
  }

  const call = async (op: CallOp): Promise<CallResult> => {
    calls.push(op)
    if (op.op === 'stat') {
      const real = targetOf(op.path)
      const node = real === undefined ? undefined : nodes[real]
      if (real === undefined || node === undefined || node.kind === 'link')
        return failed(op.op, `no such file: ${op.path}`)
      return ok(op.op, {
        size: 1,
        mode: 0o644,
        mtimeMs: 0,
        isFile: node.kind === 'file',
        isDirectory: node.kind === 'dir',
      })
    }
    if (op.op === 'readDirectory') {
      const real = targetOf(op.path)
      const node = real === undefined ? undefined : nodes[real]
      if (real === undefined || node === undefined || node.kind !== 'dir')
        return failed(op.op, `no such directory: ${op.path}`)
      const entries = Object.entries(nodes)
        .filter(([path]) => dirname(path) === real)
        .map(([path, child]) => ({
          name: basename(path),
          isFile: child.kind === 'file',
          isDirectory: child.kind === 'dir',
        }))
      return ok(op.op, entries)
    }
    if (op.op === 'mkdir') {
      const segments = op.path.split('/').filter((part) => part !== '')
      for (let index = 1; index <= segments.length; index += 1) {
        const path = `/${segments.slice(0, index).join('/')}`
        const node = nodes[path]
        if (node !== undefined && node.kind !== 'dir')
          return failed(op.op, `not a directory: ${path}`)
        nodes[path] = { kind: 'dir' }
      }
      return ok(op.op, null)
    }
    if (op.op === 'writeFile') {
      const parent = dirname(op.path)
      if (nodes[parent]?.kind !== 'dir') return failed(op.op, `no such directory: ${parent}`)
      nodes[op.path] = { kind: 'file', text: op.content }
      return ok(op.op, null)
    }
    if (op.op === 'remove') {
      for (const path of Object.keys(nodes))
        if (path === op.path || path.startsWith(`${op.path}/`)) delete nodes[path]
      return ok(op.op, null)
    }
    if (op.op === 'watch.start') return ok(op.op, op.roots)
    if (op.op === 'watch.stop') return ok(op.op, null)
    if (op.op === 'readBytes') {
      const real = targetOf(op.path)
      const node = real === undefined ? undefined : nodes[real]
      if (real === undefined || node === undefined || node.kind !== 'file')
        return failed(op.op, `no such file: ${op.path}`)
      return ok(op.op, Buffer.from(node.text, 'binary').toString('base64'))
    }
    if (op.op === 'readFile') {
      const real = targetOf(op.path)
      const node = real === undefined ? undefined : nodes[real]
      if (real === undefined || node === undefined || node.kind !== 'file')
        return failed(op.op, `no such file: ${op.path}`)
      return ok(op.op, node.text)
    }
    return failed(op.op, 'not a files op')
  }

  const ctx: PluginPodContext = {
    sessionId: 's1',
    control: {
      settingsVersions: async () => UNVERSIONED_SETTINGS,
      exposePort: async () => {
        throw new Error('this rig exposes no port')
      },
      memory: {
        list: async () => ({ project: null, group: null, memories: [] }),
        read: async () => null,
        write: async () => {
          throw new Error('this rig writes no memory')
        },
        edit: async () => {
          throw new Error('this rig edits no memory')
        },
        delete: async () => false,
      },
      mcp: EMPTY_MCP_CONTROL,
      gateway: { apiKey: async () => undefined, imageModel: async () => undefined },
      routines: EMPTY_ROUTINES,
      backlog: EMPTY_BACKLOG,
      subscriptions: EMPTY_SUBSCRIPTIONS,
      artifacts: EMPTY_ARTIFACTS,
    },
    resources: EMPTY_POD_RESOURCES,
    crew: EMPTY_CREW,
    messages: EMPTY_MESSAGES,
    classifier: EMPTY_CLASSIFIER,
    analytics: EMPTY_ANALYTICS,
    sessions: EMPTY_SESSIONS,
    worktrees: EMPTY_WORKTREES,
    append: async (drafts) => {
      for (const draft of drafts) events.push(draft as unknown as RecordEvent)
    },
    notify: async () => undefined,
    ...podLogOf({ views: VIEWS, events: () => events }),
    call,
    onDaemonEvent: (listener) => {
      watchers.add(listener)
      return () => watchers.delete(listener)
    },
    live: () => undefined,
    log: () => undefined,
  }

  const emit = (event: DaemonEvent): void => {
    for (const listener of watchers) listener({ kind: 'event', event })
  }

  return { ctx, calls, nodes, emit, events }
}

const bodyAt = (text: string | undefined): CloudSkillBody | null =>
  text === undefined ? null : { text, revision: 1, hash: `h-${text.length}` }

export type FakeTextFile = { text: string }
export type FakeCloudArgs = {
  entries: readonly CloudSkillEntry[]
  texts?: Record<string, string>
  binary?: Record<string, Uint8Array>
  frontmatter?: readonly CloudSkillText[]
}

const bytesOfText = (text: string): Uint8Array => new TextEncoder().encode(text)

export const fakeCloud = (args: FakeCloudArgs): CloudSkillSource => {
  const texts = args.texts ?? {}
  const binary = args.binary ?? {}
  return {
    entries: () => args.entries,
    files: async (entry) =>
      Object.keys(texts)
        .filter((key) => key.startsWith(`${entry.scope}:${entry.name}:`))
        .map((key) => ({
          path: key.slice(`${entry.scope}:${entry.name}:`.length),
          isText: true,
          sizeBytes: bytesOfText(texts[key] ?? '').byteLength,
        }))
        .concat(
          Object.keys(binary)
            .filter((key) => key.startsWith(`${entry.scope}:${entry.name}:`))
            .map((key) => ({
              path: key.slice(`${entry.scope}:${entry.name}:`.length),
              isText: false,
              sizeBytes: binary[key]?.byteLength ?? 0,
            })),
        ),
    frontmatter: async () => args.frontmatter ?? [],
    body: async (entry) => bodyAt(texts[`${entry.scope}:${entry.name}`]),
    file: async (entry, path) => {
      const text = texts[`${entry.scope}:${entry.name}:${path}`]
      if (text !== undefined)
        return { bytes: bytesOfText(text), isText: true, revision: 1, hash: `h-${text.length}` }
      const bytes = binary[`${entry.scope}:${entry.name}:${path}`]
      return bytes === undefined
        ? null
        : { bytes, isText: false, revision: 1, hash: `h-${bytes.byteLength}` }
    },
  }
}

export const fakeWrites = (): CloudSkillWriter & { calls: string[] } => {
  const calls: string[] = []
  return {
    calls,
    write: async (request) => {
      calls.push(
        `write ${request.scope}:${request.name}:${request.path}:${String(request.baseRevision)}`,
      )
      return { ok: true, revision: request.baseRevision === null ? 1 : request.baseRevision + 1 }
    },
    remove: async (request) => {
      calls.push(`remove ${request.scope}:${request.name}`)
      return { ok: true, revision: 0 }
    },
  }
}

export const invoke = async (args: {
  ctx: PluginPodContext
  cloud: CloudSkillSource
  writes?: CloudSkillWriter | undefined
  name: string
  input: unknown
  projectDirectory?: string
}) => {
  const ctx = withReload(args)
  const tool = skillsPodOf({ cloud: () => args.cloud, writes: () => args.writes })
    .tools?.(ctx)
    .find((candidate) => candidate.name === args.name)
  if (tool === undefined) throw new Error(`no tool ${args.name}`)
  return tool.invoke({
    input: args.input,
    signal: new AbortController().signal,
    idempotencyKey: 'k',
    projectDirectory: args.projectDirectory ?? '/repo',
    threadId: toThreadId('t1'),
  })
}

export const textOf = (outcome: Awaited<ReturnType<typeof invoke>>): string =>
  outcome.ok ? outcome.modelText : outcome.reason

export const refresh = async (args: {
  ctx: PluginPodContext
  cloud: CloudSkillSource
  writes?: CloudSkillWriter | undefined
  projectDirectory?: string
}): Promise<void> => {
  const pod = skillsPodOf({ cloud: () => args.cloud, writes: () => args.writes })
  for (const resource of pod.resources ?? []) {
    const value = await resource.load({
      ctx: args.ctx,
      directory: args.projectDirectory ?? '/repo',
    })
    await args.ctx.append([
      { type: 'resource-loaded', resource: resource.name, fingerprint: 'rig', value },
    ])
  }
}

const withReload = (args: {
  ctx: PluginPodContext
  cloud: CloudSkillSource
  writes?: CloudSkillWriter | undefined
  projectDirectory?: string
}): PluginPodContext => ({
  ...args.ctx,
  resources: { reload: async () => await refresh(args) },
})

const listingContentOf = (events: readonly RecordEvent[]): string => {
  for (const event of [...events].reverse()) {
    if (event.type === 'context-loaded' && event.slot === EContextSlot.SkillListing) {
      return event.content
    }
  }
  return ''
}

const stepBlocks = async (args: {
  ctx: PluginPodContext
  hooks: ReturnType<NonNullable<ReturnType<typeof skillsPodOf>['hooks']>> | undefined
}): Promise<readonly string[]> => {
  const listing = listingContentOf(args.ctx.events())
  let assembled: Assembled = { system: [], messages: [] }
  for (const hook of args.hooks?.beforeStep ?? [])
    assembled = await hook.run({ assembled, trace: [], signal: new AbortController().signal })
  return [...(listing === '' ? [] : [listing]), ...assembled.system.map((block) => block.text)]
}

export const step = async (args: {
  ctx: PluginPodContext
  cloud: CloudSkillSource
  writes?: CloudSkillWriter | undefined
}): Promise<readonly string[]> => {
  const ctx = withReload(args)
  const hooks = skillsPodOf({ cloud: () => args.cloud, writes: () => args.writes }).hooks?.(ctx)
  return await stepBlocks({ ctx, hooks })
}

export const turn = async (args: {
  ctx: PluginPodContext
  cloud: CloudSkillSource
  writes?: CloudSkillWriter | undefined
  projectDirectory?: string
  refresh?: boolean
}): Promise<readonly string[]> => {
  const ctx = withReload(args)
  const pod = skillsPodOf({ cloud: () => args.cloud, writes: () => args.writes })
  const hooks = pod.hooks?.(ctx)
  if (args.refresh !== false) await refresh({ ...args, ctx })
  for (const hook of hooks?.beforeTurn ?? []) {
    const outcome = await hook.run({
      threadId: toThreadId('t1'),
      projectDirectory: args.projectDirectory ?? '/repo',
    })
    const drafts = (outcome.drafts ?? []).filter(
      (draft) =>
        draft.type !== 'context-loaded' || draft.content !== listingContentOf(ctx.events()),
    )
    await ctx.append(drafts)
  }
  return await stepBlocks({ ctx, hooks })
}

export const skillDir = (name: string, body: string, extra = ''): string =>
  `---\nname: ${name}\ndescription: does ${name}\n${extra}---\n\n${body}`
