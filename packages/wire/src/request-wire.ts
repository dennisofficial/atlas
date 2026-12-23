import { z } from 'zod'

export const threadIdWireSchema = z.string().min(1).brand<'ThreadId'>()
