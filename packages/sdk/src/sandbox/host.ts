import { spawn, type ChildProcess } from 'node:child_process'
import { lstat, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { localFiles } from '../workspace-files'
import type { SandboxFiles, SandboxProcess } from './types'

const webStreamOf = (stream: NodeJS.ReadableStream | null): ReadableStream<Uint8Array> =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      if (stream === null) {
        controller.close()
        return
      }
      stream.on('data', (chunk: Buffer | string) => {
        controller.enqueue(new Uint8Array(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
      })
      stream.on('end', () => controller.close())
      stream.on('error', (error: Error) => controller.error(error))
    },
  })

const stdinOf = (child: ChildProcess): WritableStream<Uint8Array> | undefined => {
  const input = child.stdin
  if (input === null) return undefined
  return new WritableStream<Uint8Array>({
    write(chunk) {
      input.write(chunk)
    },
    close() {
      input.end()
    },
  })
}

export const hostProcess = (args: {
  readonly file: string
  readonly argv: readonly string[]
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
  readonly detached: boolean
  readonly signal?: AbortSignal | undefined
  readonly stdin?: boolean | undefined
}): SandboxProcess => {
  const child = spawn(args.file, [...args.argv], {
    cwd: args.cwd,
    env: args.env,
    detached: args.detached,
    stdio: [args.stdin === true ? 'pipe' : 'ignore', 'pipe', 'pipe'],
  })
  const kill = async (): Promise<void> => {
    if (child.pid === undefined) return
    try {
      if (args.detached) process.kill(-child.pid, 'SIGKILL')
      else child.kill('SIGKILL')
    } catch {}
  }
  args.signal?.addEventListener('abort', () => void kill(), { once: true })
  const wait = new Promise<{ exitCode: number }>((resolvePromise) => {
    child.on('close', (code) => resolvePromise({ exitCode: code ?? 1 }))
    child.on('error', () => resolvePromise({ exitCode: 1 }))
  })
  return {
    ...(child.pid === undefined ? {} : { pid: child.pid }),
    ...(args.stdin === true ? { stdin: stdinOf(child) } : {}),
    stdout: webStreamOf(child.stdout),
    stderr: webStreamOf(child.stderr),
    wait: () => wait,
    kill,
  }
}

export const hostFiles = (): SandboxFiles => ({
  ...localFiles,
  listFiles: async ({ path }) => {
    const entries = await readdir(path, { recursive: true, withFileTypes: true })
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath ?? path, entry.name))
  },
})

export const readHostBytes = async (path: string): Promise<Uint8Array | null> => {
  try {
    return await readFile(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

export const writeHostFiles = async (
  files: readonly { readonly path: string; readonly content: Uint8Array }[],
): Promise<void> => {
  for (const file of files) {
    await mkdir(dirname(file.path), { recursive: true })
    await writeFile(file.path, file.content)
  }
}

export const removeHostPath = async (args: {
  readonly path: string
  readonly force?: boolean | undefined
  readonly recursive?: boolean | undefined
}): Promise<void> => {
  await rm(args.path, { force: args.force ?? false, recursive: args.recursive ?? false })
}

export const statHostPath = async (
  path: string,
): Promise<{ kind: 'file' | 'directory'; size: number } | undefined> => {
  const info = await lstat(path).catch(() => undefined)
  if (info === undefined) return undefined
  return { kind: info.isDirectory() ? 'directory' : 'file', size: info.size }
}

export const bytesOf = async (
  value: Uint8Array | ReadableStream<Uint8Array> | null,
): Promise<Uint8Array | null> => {
  if (value === null || value instanceof Uint8Array) return value
  const chunks: Uint8Array[] = []
  let total = 0
  const reader = value.getReader()
  for (;;) {
    const next = await reader.read()
    if (next.done) break
    chunks.push(next.value)
    total += next.value.length
  }
  const joined = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk, offset)
    offset += chunk.length
  }
  return joined
}

export const textOf = async (value: Uint8Array | null): Promise<string | null> =>
  value === null ? null : new TextDecoder().decode(value)
