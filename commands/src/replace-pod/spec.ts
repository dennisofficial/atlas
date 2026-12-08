import { defineCommand, ECommandGroup, ECommandRunsIn, type TextArgs } from '@dltech/atlas-commands'
import { z } from 'zod'

export const REFUSAL_REPLACE_POD_TEXT =
  'Replacing the pod needs a confirmation. Use the Replace pod button in the session details.'

export const replacePodArgs = z.strictObject({ confirmed: z.literal(true) })

const fromText = (_argumentText: string): TextArgs => ({
  ok: false,
  reason: REFUSAL_REPLACE_POD_TEXT,
})

export const replacePod = defineCommand({
  spec: {
    name: 'replace-pod',
    summary: 'Retire this session pod and start a fresh one with a full setup',
    group: ECommandGroup.Session,
    args: replacePodArgs,
    runsIn: ECommandRunsIn.Control,
    listed: false,
    fromText,
  },
})
