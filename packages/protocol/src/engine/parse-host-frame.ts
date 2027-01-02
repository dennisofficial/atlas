import { EDaemonErrorKind, hostFrameSchema, type HostFrame } from '../frames'
import { unreadableRunOf } from './unreadable-run'

export type ParsedHostFrame =
  | { ok: true; frame: HostFrame }
  | { ok: false; key?: string | undefined; errorKind: EDaemonErrorKind; message: string }

export const parseHostFrame = (text: string): ParsedHostFrame => {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, errorKind: EDaemonErrorKind.InvalidFrame, message: 'invalid json' }
  }
  const parsed = hostFrameSchema.safeParse(json)
  if (parsed.success) return { ok: true, frame: parsed.data }
  const run = unreadableRunOf(json)
  return {
    ok: false,
    ...(run === undefined ? {} : { key: run.key }),
    errorKind: EDaemonErrorKind.InvalidFrame,
    message:
      run === undefined
        ? parsed.error.message
        : `this daemon cannot run ${run.opName}: ${parsed.error.message}`,
  }
}
