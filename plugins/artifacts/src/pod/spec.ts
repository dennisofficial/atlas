import { parseSpec, SPEC_FILE_NAME, type ArtifactSpec } from '@dltech/atlas-artifacts'
import { messageOf } from '@dltech/atlas-core'

import { readTextOf, statOf, type PodCtx } from './pod'
import { specPathOf } from './root'
import { specObjectSchema } from './schema'

export type SpecRead =
  | { ok: true; spec: ArtifactSpec; raw: Record<string, unknown> | undefined }
  | { ok: false; reason: string }

export const specOf = async (args: {
  ctx: PodCtx
  folder: string
  signal: AbortSignal
}): Promise<SpecRead> => {
  const path = specPathOf(args.folder)
  const stat = await statOf({ ctx: args.ctx, path, signal: args.signal })
  if (!stat.ok) return { ok: true, spec: parseSpec({}), raw: undefined }

  const text = await readTextOf({ ctx: args.ctx, path, signal: args.signal })
  if (!text.ok) return { ok: false, reason: `could not read ${path}: ${text.reason}` }

  let raw: unknown
  try {
    raw = JSON.parse(text.value)
  } catch (error) {
    return { ok: false, reason: `${SPEC_FILE_NAME} is not JSON: ${messageOf(error)}` }
  }

  const object = specObjectSchema.safeParse(raw)
  if (!object.success) return { ok: false, reason: `${SPEC_FILE_NAME} must hold a JSON object` }

  try {
    return { ok: true, spec: parseSpec(object.data), raw: object.data }
  } catch (error) {
    return { ok: false, reason: `${SPEC_FILE_NAME}: ${messageOf(error)}` }
  }
}
