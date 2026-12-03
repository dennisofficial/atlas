import { existsSync, readFileSync, writeFileSync } from 'node:fs'

import { z } from 'zod'

import type { ProjectFilesSource } from '../config/project-files'
import type { ScopedFileMount } from '../runtime/project-files'

export const MOUNT_GATE_DEADLINE_MS = 60_000

const GATE_POLL_MS = 25

const mountEntrySchema = z.object({
  path: z.string().min(1),
  contents: z.string(),
  mode: z.number().int().optional(),
})

const mountsOf = (text: string): readonly ScopedFileMount[] =>
  z
    .array(mountEntrySchema)
    .parse(JSON.parse(text))
    .map((entry) => ({
      path: entry.path,
      contents: entry.contents,
      mode: entry.mode ?? 0o600,
    }))

const waitForRelease = async (args: { gate: string }): Promise<void> => {
  if (!existsSync(args.gate)) writeFileSync(`${args.gate}.entered`, '1')
  const deadline = Date.now() + MOUNT_GATE_DEADLINE_MS
  while (!existsSync(args.gate) && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, GATE_POLL_MS))
  }
}

/**
 * The Cloud file mounts a rig session prepares with, read from a JSON file the scenario writes.
 * A gate holds the read open until the scenario creates the gate path, so a fault can land while
 * the mount push is still pending.
 */
export const rigProjectFilesSourceOf = (args: {
  file: string
  gate?: string | undefined
}): ProjectFilesSource => ({
  read: async () => {
    if (args.gate !== undefined && args.gate !== '') await waitForRelease({ gate: args.gate })
    return mountsOf(readFileSync(args.file, 'utf8'))
  },
})
