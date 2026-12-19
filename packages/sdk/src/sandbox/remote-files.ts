import { bytesOf } from './host'
import type { SandboxConnection, SandboxFiles } from './types'

const quote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`

const collect = async (args: {
  readonly connection: SandboxConnection
  readonly command: string
  readonly workingDirectory: string
}): Promise<{ exitCode: number; output: string }> => {
  const process = await args.connection.spawn({
    command: args.command,
    workingDirectory: args.workingDirectory,
    env: {},
  })
  const [stdout, stderr, done] = await Promise.all([
    bytesOf(process.stdout),
    bytesOf(process.stderr),
    process.wait(),
  ])
  const output = `${new TextDecoder().decode(stdout ?? new Uint8Array())}${new TextDecoder().decode(
    stderr ?? new Uint8Array(),
  )}`
  return { exitCode: done.exitCode, output }
}

/** Build a filesystem view from a connection that exposes only standard POSIX commands. */
export const remoteFiles = (connection: SandboxConnection): SandboxFiles => {
  const root = connection.workspaceRoot ?? '/workspace'
  const run = (command: string) => collect({ connection, command, workingDirectory: root })
  return {
    stat: async (path) => {
      const result = await run(`stat -c '%F %s' -- ${quote(path)} 2>/dev/null`)
      if (result.exitCode !== 0) return undefined
      const [kind, size] = result.output.trim().split(' ')
      if (kind === undefined) return undefined
      return { kind: kind === 'directory' ? 'directory' : 'file', size: Number(size ?? 0) }
    },
    list: async (path) => {
      const result = await run(`ls -1A -- ${quote(path)}`)
      if (result.exitCode !== 0) return []
      return result.output.split('\n').filter((name) => name !== '')
    },
    readText: async (path) => {
      const bytes = await bytesOf(await connection.readFile({ path }))
      if (bytes === null) throw new Error(`no such file: ${path}`)
      return new TextDecoder().decode(bytes)
    },
    listFiles: async ({ path }) => {
      const result = await run(`find ${quote(path)} -type f -print0`)
      if (result.exitCode !== 0) return []
      return result.output.split('\0').filter((file) => file !== '')
    },
  }
}
