import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { messageOf } from '@dltech/atlas-core'
import { z } from 'zod'

import { keeperOf, type DaemonOpsDeps } from './deps'

const envelopeSchema = z.object({ generation: z.string(), value: z.unknown() })

export type Carry<T> = {
  read(): T | undefined
  write(value: T): void
}

export const carryOf = <T>(args: {
  deps: DaemonOpsDeps
  name: string
  schema: z.ZodType<T>
}): Carry<T> => {
  const keeper = keeperOf(args.deps)
  const directory = join(args.deps.home, 'carry')
  const file = join(directory, `${args.name}.json`)

  const stored = (): unknown => {
    try {
      return JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      return undefined
    }
  }

  return {
    read: () => {
      const envelope = envelopeSchema.safeParse(stored())
      if (!envelope.success || envelope.data.generation !== keeper.generation) return undefined
      const value = args.schema.safeParse(envelope.data.value)
      return value.success ? value.data : undefined
    },
    write: (value) => {
      if (!keeper.durable) return
      try {
        mkdirSync(directory, { recursive: true, mode: 0o700 })
        const temporary = `${file}.tmp`
        writeFileSync(temporary, JSON.stringify({ generation: keeper.generation, value }))
        renameSync(temporary, file)
      } catch (error) {
        console.error(`atlas-daemon cannot keep ${args.name} for a restart: ${messageOf(error)}`)
      }
    },
  }
}
