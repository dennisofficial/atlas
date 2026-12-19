import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { sandboxFileTools } from './sandbox-file-tools'
import { matchesGlob } from './glob'
import { displayPath, resolveInside } from './paths'
import type { SandboxHandle } from '../sandbox/types'

const DEFAULT_READ_LIMIT = 2000
const DEFAULT_GREP_LIMIT = 100

const direntParent = (dirent: { parentPath?: string }, fallback: string): string =>
  dirent.parentPath ?? fallback

const filesUnder = async (root: string): Promise<readonly string[]> => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(direntParent(entry, root), entry.name))
}

const numbered = (lines: readonly string[], offset: number, limit: number): string =>
  lines
    .slice(offset, offset + limit)
    .map((line, index) => `${offset + index + 1}\t${line}`)
    .join('\n')

const readRange = async (args: {
  root: string
  path: string
  offset: number
  limit: number
}): Promise<string> => {
  const target = await resolveInside({ root: args.root, path: args.path })
  const content = await readFile(target, 'utf8')
  const lines = content.split('\n')
  return numbered(lines, args.offset, args.limit)
}

const grepFiles = async (args: {
  root: string
  pattern: string
  glob: string
  maxResults: number
}): Promise<readonly string[]> => {
  const matcher = new RegExp(args.pattern)
  const found: string[] = []
  for (const file of await filesUnder(args.root)) {
    const relative = displayPath({ root: args.root, path: file })
    if (!matchesGlob({ glob: args.glob, path: relative })) continue
    let content: string
    try {
      content = await readFile(file, 'utf8')
    } catch {
      continue
    }
    const lines = content.split('\n')
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index] ?? ''
      if (!matcher.test(line)) continue
      found.push(`${relative}:${index + 1}:${line}`)
      if (found.length >= args.maxResults) return found
    }
  }
  return found
}

/**
 * Read, search and change files under one root, on the host or through a sandbox connection. Every
 * path is resolved inside the root.
 */
export const fileTools = (options: {
  root?: string | undefined
  sandbox?: SandboxHandle | undefined
}): ToolSet => {
  if (options.sandbox !== undefined) return sandboxFileTools({ sandbox: options.sandbox })
  if (options.root === undefined) throw new Error('fileTools needs a root or a sandbox')
  const root = options.root
  const read = tool({
    description: 'Read a text file with line numbers. Use offset and limit to page through it.',
    inputSchema: z.object({
      path: z.string().describe('Path relative to the root.'),
      offset: z.number().int().min(0).optional().describe('Zero-based first line.'),
      limit: z.number().int().min(1).optional().describe('Maximum lines to read.'),
    }),
    execute: async ({ path, offset, limit }) =>
      readRange({
        root,
        path,
        offset: offset ?? 0,
        limit: limit ?? DEFAULT_READ_LIMIT,
      }),
  })

  const grep = tool({
    description: 'Search file contents by regular expression, optionally narrowed by a file glob.',
    inputSchema: z.object({
      pattern: z.string().describe('A JavaScript regular expression.'),
      glob: z.string().optional().describe('Only search files matching this glob.'),
      maxResults: z.number().int().min(1).optional().describe('Stop after this many matches.'),
    }),
    execute: async ({ pattern, glob, maxResults }) =>
      (
        await grepFiles({
          root,
          pattern,
          glob: glob ?? '**/*',
          maxResults: maxResults ?? DEFAULT_GREP_LIMIT,
        })
      ).join('\n'),
  })

  const glob = tool({
    description: 'List files under the root that match a glob.',
    inputSchema: z.object({ pattern: z.string().describe('A glob such as **/*.ts.') }),
    execute: async ({ pattern }) =>
      (await filesUnder(root))
        .map((file) => displayPath({ root, path: file }))
        .filter((path) => matchesGlob({ glob: pattern, path }))
        .join('\n'),
  })

  const write = tool({
    description: 'Write a file, creating the directories above it.',
    inputSchema: z.object({
      path: z.string().describe('Path relative to the root.'),
      content: z.string().describe('The whole file content.'),
    }),
    execute: async ({ path, content }) => {
      const target = await resolveInside({ root, path })
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, content, 'utf8')
      return `wrote ${displayPath({ root, path: target })}`
    },
  })

  const edit = tool({
    description: 'Replace one exact, unique string in a file.',
    inputSchema: z.object({
      path: z.string().describe('Path relative to the root.'),
      oldString: z.string().describe('The exact text to replace. It must occur once.'),
      newString: z.string().describe('The replacement text.'),
    }),
    execute: async ({ path, oldString, newString }) => {
      const target = await resolveInside({ root, path })
      const content = await readFile(target, 'utf8')
      const first = content.indexOf(oldString)
      if (first === -1) throw new Error(`oldString not found in ${path}`)
      if (content.indexOf(oldString, first + oldString.length) !== -1) {
        throw new Error(`oldString is not unique in ${path}`)
      }
      await writeFile(target, content.replace(oldString, newString), 'utf8')
      return `edited ${displayPath({ root, path: target })}`
    },
  })

  return { read, grep, glob, write, edit }
}
