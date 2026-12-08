import { z } from 'zod'

export const testflightLatestBuildInputSchema = z.strictObject({})
export type TestflightLatestBuildInput = z.infer<typeof testflightLatestBuildInputSchema>

export const testflightLatestBuildReplySchema = z.object({ buildNumber: z.string().nullable() })
export type TestflightLatestBuildReply = z.infer<typeof testflightLatestBuildReplySchema>
