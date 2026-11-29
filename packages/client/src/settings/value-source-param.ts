import { EConfigLayer } from '@dltech/atlas-core'
import { z } from 'zod'

import type { IValueSource, IValueSourceRow } from './value-source'

export type IValueSourceSheet = { title: string; chain: IValueSourceRow[] }

const rowSchema = z.object({
  layer: z.enum(EConfigLayer),
  name: z.string(),
  valueLabel: z.string(),
  href: z.string().nullable(),
  isWinner: z.boolean(),
  isCurrent: z.boolean(),
})

const sheetSchema = z.object({ title: z.string(), chain: z.array(rowSchema) })

export const valueSourceParamOf = ({
  title,
  source,
}: {
  title: string
  source: IValueSource
}): string => JSON.stringify({ title, chain: source.chain } satisfies IValueSourceSheet)

export const valueSourceSheetOfParam = (raw: string | undefined): IValueSourceSheet | null => {
  if (raw === undefined) return null
  try {
    const parsed = sheetSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
