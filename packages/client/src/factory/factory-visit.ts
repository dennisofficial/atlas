import { z } from 'zod'

export const FACTORY_VISIT_GAP_MS = 30 * 60 * 1000

const visitSchema = z.strictObject({
  since: z.iso.datetime().nullable(),
  seenAt: z.iso.datetime(),
})

export type FactoryVisit = z.infer<typeof visitSchema>

export const factoryVisitFrom = (stored: string | null): FactoryVisit | null => {
  if (stored === null) return null
  try {
    const parsed = visitSchema.safeParse(JSON.parse(stored))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export const factoryVisitOf = (args: {
  stored: FactoryVisit | null
  now: number
}): FactoryVisit => {
  const { stored, now } = args
  const seenAt = new Date(now).toISOString()
  if (stored === null) return { since: null, seenAt }
  const sameVisit = now - Date.parse(stored.seenAt) < FACTORY_VISIT_GAP_MS
  return { since: sameVisit ? stored.since : stored.seenAt, seenAt }
}
