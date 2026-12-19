import {
  ProcessPort,
  type ProcessHandle,
  type SpawnCommand,
  type ThreadId,
} from '@dltech/atlas-core'

import { quote } from './connection'
import type { EveSandboxConnection, EveSandboxProcess } from './types'

const pipeInto = (
  source: ReadableStream<Uint8Array>,
  controller: ReadableStreamDefaultController<Uint8Array>,
): Promise<void> =>
  source.pipeTo(new WritableStream({ write: (chunk) => controller.enqueue(chunk) }))

export class EveProcessPort extends ProcessPort {
  constructor(private readonly connection: EveSandboxConnection) {
    super()
  }

  spawn(args: SpawnCommand): ProcessHandle {
    const [head, ...rest] = args.cmd
    const command = [head ?? 'bash', ...rest].map(quote).join(' ')
    let process: EveSandboxProcess | undefined
    const started = Promise.resolve(
      this.connection.spawn({
        command,
        workingDirectory: args.cwd,
        env: Object.fromEntries(
          Object.entries(args.env ?? {}).filter(
            (entry): entry is [string, string] => entry[1] !== undefined,
          ),
        ),
      }),
    )
    const streamOf = (pick: (value: EveSandboxProcess) => ReadableStream<Uint8Array>) =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          void started
            .then(async (value) => {
              process = value
              await pipeInto(pick(value), controller)
            })
            .then(() => controller.close())
            .catch((error: unknown) => controller.error(error))
        },
      })
    return {
      stdout: streamOf((value) => value.stdout),
      stderr: streamOf((value) => value.stderr),
      exited: started
        .then((value) => value.wait())
        .then((result) => result.exitCode)
        .catch(() => 1),
      terminate: () => {
        void process?.kill()
      },
    }
  }

  which(args: { command: string; threadId?: ThreadId | undefined }): string | null {
    return args.command
  }
}
