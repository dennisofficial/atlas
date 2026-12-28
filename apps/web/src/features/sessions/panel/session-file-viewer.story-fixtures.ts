import {
  EChangeFileStatus,
  type SessionChangesOutput,
  type SessionStatusOutput,
  type SessionViewOutput,
  sessionStatusOutputSchema,
  sessionViewOutputSchema,
} from '@dltech/atlas-protocol'
import { ESessionStatus } from '@dltech/atlas-core'

import { THREAD_PANELS_KEY } from '@/features/threads/panel/thread-panel-memory'

import { SESSION_PANE_KEY } from './pane-memory'

export const STORY_SESSION_ID = '4d1f0c7a-0000-4000-8000-000000000004'

export const STORY_CONTEXT_PATH = 'context/brief.md'

const TRPC_MARKER = '/v1/trpc/'

const SIGNED_PREFIX = 'https://file-viewer.fixture.invalid/change-content/'

const CHECKOUT_ID = 'co-story'

const WORKTREE = '/work/atlas-changes-folder-default'

const PLAN_MARKDOWN = `# Changes quickstart

This file opens from the workspace tree over the transcript. The pane on the side stays put.

## What to check

1. The **rendered** view formats this list.
2. The source toggle shows the raw Markdown.
3. Closing the viewer returns to the transcript.

> Files opened from Changes and Files share this viewer.
`

const VIEWER_TS_BASE = `export function labelOf(path: string): string {
  return path.split('/').at(-1) ?? path
}
`

const VIEWER_TS_CURRENT = `export function labelOf(path: string): string {
  return path.split('/').at(-1) ?? path
}

export function directoryOf(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash === -1 ? '' : path.slice(0, slash)
}

export function extensionOf(path: string): string {
  const name = labelOf(path)
  const dot = name.lastIndexOf('.')
  return dot === -1 ? '' : name.slice(dot + 1)
}
`

const README_MARKDOWN = `# Story workspace

A tiny checkout used by the file viewer story.
`

const CONTEXT_MARKDOWN = `# Context brief

The context mirror feeds the same viewer with a separate target.

- Files opened from Files use the workspace source.
- Files opened from Changes use the diff source.
- Context files keep their source and rendered toggle.
`

export const STORY_STATUS: SessionStatusOutput = sessionStatusOutputSchema.parse({
  state: ESessionStatus.Idle,
  lease: { epoch: 1, holderHostId: 7, live: true },
})

export const STORY_VIEW: SessionViewOutput = sessionViewOutputSchema.parse({
  at: 0,
  status: STORY_STATUS,
  context: null,
  spend: {
    rows: [],
    tally: {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      uncachedInputTokens: 0,
      costUsd: null,
    },
  },
  compute: { costUsd: null, running: false, tick: null },
  checkouts: {
    repos: [
      {
        repo: 'owner/atlas',
        base: 'main',
        head: 'atlas/changes-folder-default',
        branches: [
          {
            name: 'atlas/changes-folder-default',
            sha: 'abc1234',
            worktreePath: WORKTREE,
          },
        ],
      },
    ],
    primary: { repo: 'owner/atlas', branch: 'atlas/changes-folder-default' },
  },
  pullRequests: [],
  subscriptions: [],
  mcpTasks: [],
  pluginViews: {},
})

const changedFiles: SessionChangesOutput['checkouts'][number]['files'] = [
  {
    path: 'src/viewer.ts',
    oldPath: null,
    status: EChangeFileStatus.Modified,
    additions: 9,
    deletions: 0,
    binary: false,
    size: VIEWER_TS_CURRENT.length,
    baseHash: 'story-base-viewer',
    currentHash: 'story-current-viewer',
  },
]

export const STORY_CHANGES: SessionChangesOutput = {
  checkouts: [
    {
      checkoutId: CHECKOUT_ID,
      repo: 'owner/atlas',
      worktreePath: WORKTREE,
      base: 'main',
      updatedAt: Date.parse('2026-12-01T09:00:00.000Z'),
      files: changedFiles,
    },
  ],
}

type FixtureInput = Record<string, unknown>

const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined

const inputOf = (url: string): FixtureInput => {
  const parsed = new URL(url, 'http://storybook.local')
  const raw = parsed.searchParams.get('input')
  if (raw === null) return {}
  try {
    const json: unknown = JSON.parse(raw)
    return typeof json === 'object' && json !== null ? (json as FixtureInput) : {}
  } catch {
    return {}
  }
}

const treeOf = (directory: string) => {
  if (directory === 'src') {
    return {
      directory,
      entries: [
        { name: 'notes.md', isDirectory: false, changed: false },
        { name: 'plan.md', isDirectory: false, changed: false },
        { name: 'viewer.ts', isDirectory: false, changed: true },
      ],
    }
  }
  return {
    directory,
    entries: [
      { name: 'src', isDirectory: true, changed: false },
      { name: 'README.md', isDirectory: false, changed: false },
      { name: 'package.json', isDirectory: false, changed: false },
    ],
  }
}

const textFile = (path: string, content: string) => ({
  file: { type: 'text', path, content, truncated: false, bytes: content.length },
})

const readOf = (path: string) => {
  if (path === 'src/plan.md') return textFile(path, PLAN_MARKDOWN)
  if (path === 'src/viewer.ts') return textFile(path, VIEWER_TS_CURRENT)
  if (path === 'src/notes.md') return textFile(path, '# Notes\n\nA second workspace file.\n')
  if (path === 'README.md') return textFile(path, README_MARKDOWN)
  return { file: { type: 'refused', path, reason: 'this fixture has no content for that path' } }
}

const contextOf = (path: string) => textFile(path, CONTEXT_MARKDOWN)

const changeContentOf = (input: FixtureInput) => {
  const path = textOf(input['path']) ?? 'src/viewer.ts'
  const side = textOf(input['side']) ?? 'current'
  return {
    url: `${SIGNED_PREFIX}${side}-${encodeURIComponent(path)}`,
    hash: side === 'base' ? 'story-base-viewer' : 'story-current-viewer',
    size: side === 'base' ? VIEWER_TS_BASE.length : VIEWER_TS_CURRENT.length,
    validUntil: 0,
  }
}

const trpcReply = (data: unknown): Response => Response.json({ result: { data } })

const trpcResponseOf = (procedure: string, url: string): Response | undefined => {
  const input = inputOf(url)
  if (procedure === 'files.tree') return trpcReply(treeOf(textOf(input['directory']) ?? ''))
  if (procedure === 'files.search') return trpcReply({ paths: [], truncated: false })
  if (procedure === 'files.read') return trpcReply(readOf(textOf(input['path']) ?? ''))
  if (procedure === 'contextMirror.read')
    return trpcReply(contextOf(textOf(input['path']) ?? STORY_CONTEXT_PATH))
  if (procedure === 'sessions.changes') return trpcReply(STORY_CHANGES)
  if (procedure === 'sessions.changeContent') return trpcReply(changeContentOf(input))
  if (procedure === 'sessions.holdPod') return trpcReply({ held: true })
  if (procedure === 'sessions.wake' || procedure === 'sessions.wakePod')
    return trpcReply({ state: 'awake' })
  return undefined
}

const signedResponseOf = (url: string): Response => {
  const current = url.includes('/current-')
  return new Response(current ? VIEWER_TS_CURRENT : VIEWER_TS_BASE, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  })
}

const urlOf = (input: Parameters<typeof fetch>[0]): string => {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return input.url
}

const procedureOf = (url: string): string | undefined => {
  const at = url.indexOf(TRPC_MARKER)
  if (at === -1) return undefined
  return url.slice(at + TRPC_MARKER.length).split('?')[0]
}

const fixtureResponseOf = (url: string): Response | undefined => {
  if (url.startsWith(SIGNED_PREFIX)) return signedResponseOf(url)
  const procedure = procedureOf(url)
  return procedure === undefined ? undefined : trpcResponseOf(procedure, url)
}

const memoryOf = (key: string): Record<string, unknown> => {
  try {
    const raw = window.localStorage.getItem(key)
    const json: unknown = raw === null ? {} : JSON.parse(raw)
    return typeof json === 'object' && json !== null ? (json as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

const seedMemory = (key: string, memory: Record<string, unknown>): void => {
  window.localStorage.setItem(key, JSON.stringify({ ...memoryOf(key), [STORY_SESSION_ID]: memory }))
}

const clearMemory = (key: string): void => {
  const memories = memoryOf(key)
  delete memories[STORY_SESSION_ID]
  window.localStorage.setItem(key, JSON.stringify(memories))
}

export function installStoryFixture(): () => void {
  const original = globalThis.fetch
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const response = fixtureResponseOf(urlOf(input))
    return response ?? original(input, init)
  }) as typeof fetch
  seedMemory(SESSION_PANE_KEY, { tab: 'files', collapsed: false, detailsOpen: false })
  seedMemory(THREAD_PANELS_KEY, { openFolders: ['src'] })
  return () => {
    globalThis.fetch = original
    clearMemory(SESSION_PANE_KEY)
    clearMemory(THREAD_PANELS_KEY)
  }
}
