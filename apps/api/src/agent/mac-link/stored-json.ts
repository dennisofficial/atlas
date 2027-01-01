import type { z } from 'zod'

export const parsedJson = <T>(schema: z.ZodType<T>, raw: string | null): T | undefined => {
  if (raw === null) return undefined
  try {
    return schema.safeParse(JSON.parse(raw)).data
  } catch {
    return undefined
  }
}
