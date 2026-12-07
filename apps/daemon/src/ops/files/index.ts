import { lstat, mkdir, readFile, readdir, readlink, rename, rm, stat } from 'node:fs/promises'

import { type DaemonGroupFactory, defineOp } from '@dltech/atlas-protocol/engine'

import { type DaemonOpsDeps, ripgrepOf } from '../deps'
import { digestFile } from './digest-file'
import { fetchToFile } from './fetch-to-file'
import { grepRipgrep } from './grep'
import { putFile } from './put-file'
import { searchFiles } from './search-files'
import { writeFileOp } from './write-file'

export const FILE_READ_DEADLINE_MS = 60_000

const decodeStrict = (bytes: Uint8Array): string | null => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

const globPaths = async (args: {
  pattern: string
  cwd: string
  dot?: boolean | undefined
  signal: AbortSignal
}): Promise<string[]> => {
  await stat(args.cwd)
  const found: string[] = []
  const glob = new Bun.Glob(args.pattern)
  for await (const path of glob.scan({ cwd: args.cwd, onlyFiles: false, dot: args.dot ?? false })) {
    if (args.signal.aborted) break
    found.push(path)
  }
  return found.sort()
}

export const filesGroup =
  (deps: DaemonOpsDeps): DaemonGroupFactory =>
  () => {
    const deadlineMs = deps.fileReadDeadlineMs ?? FILE_READ_DEADLINE_MS
    return {
      name: 'files',
      ops: [
        defineOp({
          op: 'stat',
          deadlineMs,
          run: async ({ op }) => {
            const info = await stat(op.path)
            return {
              size: info.size,
              mode: info.mode,
              mtimeMs: info.mtimeMs,
              isFile: info.isFile(),
              isDirectory: info.isDirectory(),
            }
          },
        }),
        defineOp({
          op: 'readLink',
          deadlineMs,
          run: async ({ op }) => {
            const info = await lstat(op.path)
            return info.isSymbolicLink() ? await readlink(op.path) : null
          },
        }),
        defineOp({
          op: 'readFile',
          deadlineMs,
          run: async ({ op }) => await readFile(op.path, 'utf8'),
        }),
        defineOp({
          op: 'readBytes',
          deadlineMs,
          run: async ({ op }) => Buffer.from(await readFile(op.path)).toString('base64'),
        }),
        defineOp({
          op: 'readTextForEdit',
          deadlineMs,
          run: async ({ op }) => {
            const bytes = new Uint8Array(await readFile(op.path))
            return {
              text: new TextDecoder('utf-8', { fatal: false }).decode(bytes),
              strict: decodeStrict(bytes),
            }
          },
        }),
        defineOp({
          op: 'writeFile',
          run: async ({ op }) => {
            await writeFileOp({ op })
            return null
          },
        }),
        defineOp({
          op: 'remove',
          run: async ({ op }) => {
            await rm(op.path, { recursive: true, force: true })
            return null
          },
        }),
        defineOp({
          op: 'mkdir',
          run: async ({ op }) => {
            await mkdir(op.path, { recursive: true })
            return null
          },
        }),
        defineOp({
          op: 'rename',
          run: async ({ op }) => {
            await rename(op.from, op.to)
            return null
          },
        }),
        defineOp({
          op: 'fetchToFile',
          run: async ({ op, ctx }) => {
            await fetchToFile({ op, signal: ctx.signal })
            return null
          },
        }),
        defineOp({
          op: 'digestFile',
          run: async ({ op }) => await digestFile({ path: op.path }),
        }),
        defineOp({
          op: 'putFile',
          run: async ({ op, ctx }) => await putFile({ op, signal: ctx.signal }),
        }),
        defineOp({
          op: 'readDirectory',
          deadlineMs,
          run: async ({ op }) => {
            const entries = await readdir(op.path, { withFileTypes: true })
            return entries.map((entry) => ({
              name: entry.name,
              isFile: entry.isFile(),
              isDirectory: entry.isDirectory(),
            }))
          },
        }),
        defineOp({
          op: 'glob',
          deadlineMs,
          run: async ({ op, ctx }) =>
            await globPaths({ pattern: op.pattern, cwd: op.cwd, dot: op.dot, signal: ctx.signal }),
        }),
        defineOp({
          op: 'searchFiles',
          deadlineMs,
          run: async ({ op, ctx }) => await searchFiles({ op, env: deps.env, signal: ctx.signal }),
        }),
        defineOp({
          op: 'grep',
          deadlineMs,
          run: async ({ op, ctx }) =>
            await grepRipgrep({ op, rg: ripgrepOf(deps), env: deps.env, signal: ctx.signal }),
        }),
      ],
    }
  }
