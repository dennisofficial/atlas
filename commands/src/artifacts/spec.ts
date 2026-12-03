import { defineCommand, EClientAction, ECommandGroup, ECommandRunsIn } from '@dltech/atlas-commands'
import { z } from 'zod'

export const artifacts = defineCommand({
  spec: {
    name: 'artifacts',
    summary: 'browse your artifacts and edit the data they read',
    group: ECommandGroup.Workspace,
    args: z.strictObject({}),
    runsIn: ECommandRunsIn.Client,
    opens: EClientAction.Artifacts,
  },
})
