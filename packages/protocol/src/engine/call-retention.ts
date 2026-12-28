export type CallRetention = { maxAgeMs: number; maxBytes: number }

export const CALL_RETENTION: CallRetention = {
  maxAgeMs: 60 * 60 * 1000,
  maxBytes: 256 * 1024 * 1024,
}
