import { z } from 'zod'

const missingProcedureSchema = z.object({
  message: z.string().regex(/procedure (found )?on path/),
  data: z.object({ code: z.literal('NOT_FOUND') }),
})

export const isUnsupportedFactoryError = (error: unknown): boolean =>
  missingProcedureSchema.safeParse(error).success
