import type { EveSandboxConnection } from './types'

export const quote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`

export const bytesOf = async (
  value: Uint8Array | ReadableStream<Uint8Array> | null,
): Promise<Uint8Array | null> => {
  if (value === null || value instanceof Uint8Array) return value
  return new Uint8Array(await new Response(value).arrayBuffer())
}

export const textOf = async (stream: ReadableStream<Uint8Array>): Promise<string> =>
  await new Response(stream).text()

export type CommandResult = {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

export const runCommand = async (args: {
  readonly connection: EveSandboxConnection
  readonly command: string
  readonly workingDirectory: string
  readonly signal?: AbortSignal | undefined
}): Promise<CommandResult> => {
  const process = await args.connection.spawn({
    command: args.command,
    workingDirectory: args.workingDirectory,
    env: {},
    ...(args.signal === undefined ? {} : { signal: args.signal }),
  })
  const [stdout, stderr, result] = await Promise.all([
    textOf(process.stdout),
    textOf(process.stderr),
    process.wait(),
  ])
  return { exitCode: result.exitCode, stdout, stderr }
}

export const runChecked = async (args: {
  readonly connection: EveSandboxConnection
  readonly what: string
  readonly command: string
  readonly workingDirectory: string
}): Promise<CommandResult> => {
  const result = await runCommand(args)
  if (result.exitCode === 0) return result
  const reason = result.stderr.trim() === '' ? `exit code ${result.exitCode}` : result.stderr.trim()
  throw new Error(`${args.what} failed in the sandbox: ${reason}`)
}
