import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import type { RecordEvent } from '@dltech/atlas-core'
import { tool } from 'ai'
import { z } from 'zod'

import type { WorkspaceFiles } from '../workspace-files'

export const workspace = async (prefix = 'atlas-instructions-'): Promise<string> =>
  mkdtemp(join(tmpdir(), prefix))

export const repoOf = async (): Promise<string> => {
  const repo = await workspace()
  await mkdir(join(repo, '.git'))
  return repo
}

export const write = async (path: string, content: string): Promise<void> => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content, 'utf8')
}

export const sentOf = (request: { assembled?: unknown } | undefined): string =>
  JSON.stringify(request?.assembled ?? {})

export const contextEventsOf = (events: readonly RecordEvent[]) =>
  events.flatMap((event) => (event.type === 'context-loaded' ? [event] : []))

const directoriesOf = (files: Readonly<Record<string, string>>): ReadonlySet<string> => {
  const directories = new Set<string>()
  for (const path of Object.keys(files)) {
    let current = dirname(path)
    while (!directories.has(current)) {
      directories.add(current)
      const parent = dirname(current)
      if (parent === current) break
      current = parent
    }
  }
  return directories
}

export const virtualWorkspace = (args: {
  files: Record<string, string>
  links?: readonly string[]
}) => {
  const directories = directoriesOf(args.files)
  const links = args.links ?? []
  const reads: string[] = []
  const files: WorkspaceFiles = {
    stat: async (path) => {
      if (links.some((link) => path === link || path.startsWith(`${link}/`))) return undefined
      const content = args.files[path]
      if (content !== undefined) return { kind: 'file', size: Buffer.byteLength(content) }
      return directories.has(path) ? { kind: 'directory', size: 0 } : undefined
    },
    list: async () => [],
    readText: async (path) => {
      reads.push(path)
      const content = args.files[path]
      if (content === undefined) throw new Error(`virtual file missing: ${path}`)
      return content
    },
  }
  return { files, reads }
}

export const touch = (callId: string, path: string) => ({
  calls: [{ callId, name: 'touch', input: { path } }],
})

export const touchTool = {
  touch: tool({
    inputSchema: z.object({ path: z.string() }),
    execute: async () => 'ok',
  }),
}
