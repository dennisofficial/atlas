import { posix } from 'node:path'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import type { SandboxFiles, SandboxHandle } from '../sandbox/types'
import { matchesGlob } from './glob'
import { PathOutsideRootError } from './paths'

const DEFAULT_READ_LIMIT = 2000
const DEFAULT_GREP_LIMIT = 100

export const resolveSandboxPath = (args: { root: string; path: string }): string => {
  if (posix.isAbsolute(args.path) || args.path.split('/').includes('..')) {
    throw new PathOutsideRootError(args.path, args.root)
  }
  const target = posix.normalize(posix.join(args.root, args.path))
  const prefix = args.root.endsWith('/') ? args.root : `${args.root}/`
  if (target !== args.root && !target.startsWith(prefix)) {
    throw new PathOutsideRootError(args.path, args.root)
  }
  return target
}

const display = (root: string, path: string): string =>
  posix.relative(root, path) === '' ? '.' : posix.relative(root, path)

const numbered = (lines: readonly string[], offset: number, limit: number): string =>
  lines
    .slice(offset, offset + limit)
    .map((line, index) => `${offset + index + 1}\t${line}`)
    .join('\n')

const allFiles = async (files: SandboxFiles, root: string): Promise<readonly string[]> =>
  files.listFiles({ path: root })

const grepFiles = async (args: {
  files: SandboxFiles
  root: string
  pattern: string
  glob: string
  maxResults: number
}): Promise<readonly string[]> => {
  const matcher = new RegExp(args.pattern)
  const found: string[] = []
  for (const file of await allFiles(args.files, args.root)) {
    const relative = display(args.root, file)
    if (!matchesGlob({ glob: args.glob, path: relative })) continue
    let content: string
    try {
      content = await args.files.readText(file)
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

/** `fileTools` over a sandbox connection, for a provider that keeps files off the host. */
export const sandboxFileTools = ({ sandbox }: { sandbox: SandboxHandle }): ToolSet => {
  const withRoot = async <T>(
    run: (args: { root: string; files: SandboxFiles }) => Promise<T>,
  ): Promise<T> => {
    const [root, files] = await Promise.all([sandbox.root(), sandbox.files()])
    sandbox.touch()
    try {
      return await run({ root, files })
    } finally {
      sandbox.touch()
    }
  }

  const read = tool({
    description: 'Read a text file with line numbers. Use offset and limit to page through it.',
    inputSchema: z.object({
      path: z.string().describe('Path relative to the root.'),
      offset: z.number().int().min(0).optional().describe('Zero-based first line.'),
      limit: z.number().int().min(1).optional().describe('Maximum lines to read.'),
    }),
    execute: async ({ path, offset, limit }) =>
      withRoot(async ({ root, files }) => {
        const content = await files.readText(resolveSandboxPath({ root, path }))
        return numbered(content.split('\n'), offset ?? 0, limit ?? DEFAULT_READ_LIMIT)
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
      withRoot(async ({ root, files }) =>
        (
          await grepFiles({
            files,
            root,
            pattern,
            glob: glob ?? '**/*',
            maxResults: maxResults ?? DEFAULT_GREP_LIMIT,
          })
        ).join('\n'),
      ),
  })

  const glob = tool({
    description: 'List files under the root that match a glob.',
    inputSchema: z.object({ pattern: z.string().describe('A glob such as **/*.ts.') }),
    execute: async ({ pattern }) =>
      withRoot(async ({ root, files }) =>
        (await allFiles(files, root))
          .map((file) => display(root, file))
          .filter((path) => matchesGlob({ glob: pattern, path }))
          .join('\n'),
      ),
  })

  const write = tool({
    description: 'Write a file, creating the directories above it.',
    inputSchema: z.object({
      path: z.string().describe('Path relative to the root.'),
      content: z.string().describe('The whole file content.'),
    }),
    execute: async ({ path, content }) =>
      withRoot(async ({ root }) => {
        const target = resolveSandboxPath({ root, path })
        const connection = await sandbox.connection()
        await connection.writeFiles({
          files: [{ path: target, content: new TextEncoder().encode(content) }],
        })
        return `wrote ${display(root, target)}`
      }),
  })

  const edit = tool({
    description: 'Replace one exact, unique string in a file.',
    inputSchema: z.object({
      path: z.string().describe('Path relative to the root.'),
      oldString: z.string().describe('The exact text to replace. It must occur once.'),
      newString: z.string().describe('The replacement text.'),
    }),
    execute: async ({ path, oldString, newString }) =>
      withRoot(async ({ root, files }) => {
        const target = resolveSandboxPath({ root, path })
        const content = await files.readText(target)
        const first = content.indexOf(oldString)
        if (first === -1) throw new Error(`oldString not found in ${path}`)
        if (content.indexOf(oldString, first + oldString.length) !== -1) {
          throw new Error(`oldString is not unique in ${path}`)
        }
        const connection = await sandbox.connection()
        await connection.writeFiles({
          files: [
            {
              path: target,
              content: new TextEncoder().encode(content.replace(oldString, newString)),
            },
          ],
        })
        return `edited ${display(root, target)}`
      }),
  })

  return { read, grep, glob, write, edit }
}
