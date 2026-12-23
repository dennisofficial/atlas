import { join, resolve } from 'node:path'

import { chatGroups } from './reference-prose-chat'
import { codingPlugins } from './reference-prose-coding'
import { controlGroups } from './reference-prose-controls'
import { creatingGroups } from './reference-prose-core'
import { durableSinkGroups } from './reference-prose-durable'
import { eveGroups } from './reference-prose-eve'
import { folderGroups } from './reference-prose-folder'
import { pluginGroups } from './reference-prose-plugins'
import { remoteGroups } from './reference-prose-remote'
import { remoteTailGroups } from './reference-prose-remote-tail'
import { truncateGroups } from './reference-prose-truncate'
import { eventPolicyGroups } from './reference-prose-event-policy'
import { sandboxGroups } from './reference-prose-sandbox'
import { storeGroups } from './reference-prose-stores'
import { streamGroups, resumeTokenGroups } from './reference-prose-stream'
import { coreToolGroups, toolsPageGroups } from './reference-prose-tools'
import type { ReferenceGroupProse } from './reference-prose-types'
import { testingGroups } from './reference-prose-testing'
import {
  postgresStoreGroups,
  resumeStoreGroups,
  sqliteStoreGroups,
  streamStoreGroups,
} from './reference-prose-stream-store'
import { toolPartGroups } from './reference-prose-tool-parts'
import { toolShapeGroups } from './reference-prose-tool-shapes'
import { vercelGroups } from './reference-prose-vercel'
import { workflowGroups } from './reference-prose-workflow'

const repositoryRoot = resolve(import.meta.dir, '../../..')

export type SdkReferencePage = {
  readonly slug: string
  readonly title: string
  readonly source: string
  readonly groups: readonly ReferenceGroupProse[]
}

export const sdkReferencePages: readonly SdkReferencePage[] = [
  {
    slug: 'reference',
    title: 'Core',
    source: 'packages/sdk/src/index.ts',
    groups: [
      ...creatingGroups,
      ...controlGroups,
      ...coreToolGroups,
      ...storeGroups,
      ...eventPolicyGroups,
      ...resumeTokenGroups,
    ],
  },
  {
    slug: 'reference-plugins',
    title: 'Plugins, adapters and UI',
    source: 'packages/sdk/src/index.ts',
    groups: [
      codingPlugins,
      ...pluginGroups,
      ...streamGroups,
      ...toolShapeGroups,
      ...toolPartGroups,
    ],
  },
  {
    slug: 'reference-tools',
    title: 'Tools',
    source: 'packages/sdk/src/prebuilt/index.ts',
    groups: toolsPageGroups,
  },
  {
    slug: 'reference-sandbox',
    title: 'Sandbox',
    source: 'packages/sdk/src/sandbox/index.ts',
    groups: sandboxGroups,
  },
  {
    slug: 'reference-sandbox-vercel',
    title: 'Vercel sandbox',
    source: 'packages/sdk/src/sandbox/vercel/index.ts',
    groups: vercelGroups,
  },
  {
    slug: 'reference-sandbox-eve',
    title: 'eve sandbox',
    source: 'packages/sdk/src/sandbox/eve/index.ts',
    groups: eveGroups,
  },
  {
    slug: 'reference-workflow',
    title: 'Workflow',
    source: 'packages/sdk/src/workflow/index.ts',
    groups: workflowGroups,
  },
  {
    slug: 'reference-remote',
    title: 'Remote',
    source: 'packages/sdk/src/remote/index.ts',
    groups: [
      ...remoteGroups,
      ...remoteTailGroups,
      ...durableSinkGroups,
      ...truncateGroups,
      ...resumeStoreGroups,
    ],
  },
  {
    slug: 'reference-folder',
    title: 'Agent folder',
    source: 'packages/sdk/src/folder/index.ts',
    groups: folderGroups,
  },
  {
    slug: 'reference-chat',
    title: 'Chat',
    source: 'packages/sdk/src/chat/index.ts',
    groups: chatGroups,
  },
  {
    slug: 'reference-testing',
    title: 'Testing',
    source: 'packages/sdk/src/testing/index.ts',
    groups: testingGroups,
  },
  {
    slug: 'reference-store',
    title: 'Stream store',
    source: 'packages/sdk/src/streams/index.ts',
    groups: streamStoreGroups,
  },
  {
    slug: 'reference-store-sqlite',
    title: 'SQLite stream store',
    source: 'packages/sdk/src/streams/sqlite.ts',
    groups: sqliteStoreGroups,
  },
  {
    slug: 'reference-store-postgres',
    title: 'Postgres stream store',
    source: 'packages/sdk/src/streams/postgres.ts',
    groups: postgresStoreGroups,
  },
]

export const sdkReferenceFile = (page: SdkReferencePage, root = repositoryRoot): string =>
  join(root, page.source)

export const sdkEntryFiles = (root = repositoryRoot): readonly string[] =>
  sdkReferencePages.map((page) => sdkReferenceFile(page, root))

export const sdkEntryFilesOf = (slug: string, root = repositoryRoot): readonly string[] => {
  const page = sdkReferencePages.find((candidate) => candidate.slug === slug)
  if (page === undefined) throw new Error(`No SDK reference page \`${slug}\`.`)
  return [sdkReferenceFile(page, root)]
}

export const isSdkEntryFiles = (files: readonly string[]): boolean => {
  const entryFiles = sdkEntryFiles()
  return (
    files.length === entryFiles.length &&
    files.every((file, index) => resolve(file) === resolve(entryFiles[index] ?? ''))
  )
}
