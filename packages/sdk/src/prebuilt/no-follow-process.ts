import type { ProcessPort, SpawnCommand } from '@dltech/atlas-core'

const FOLLOW_FLAGS = new Set(['--follow', '-L'])
const RIPGREP_BINARY = /(^|[\\/])rg(\.exe)?$/

const withoutFollow = (command: readonly string[]): readonly string[] => {
  const binary = command[0]
  if (binary === undefined || !RIPGREP_BINARY.test(binary)) return command
  return [binary, ...command.slice(1).filter((argument) => !FOLLOW_FLAGS.has(argument))]
}

/** A `ProcessPort` that keeps ripgrep from following a symlink out of the search root. */
export const noFollowProcesses = (processes: ProcessPort): ProcessPort =>
  new Proxy(processes, {
    get(target, key, receiver) {
      if (key !== 'spawn') return Reflect.get(target, key, receiver)
      return (args: SpawnCommand) => target.spawn({ ...args, cmd: withoutFollow(args.cmd) })
    },
  })
