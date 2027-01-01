import { PromptFragment } from '@dltech/atlas-core'
import { EMPTY_POD, type PodSlot } from '@dltech/atlas-plugin-sdk'

import { BacklogTool } from './tool'

export const BACKLOG_TOOLS = ['backlog'] as const

class BacklogFragment extends PromptFragment {
  readonly id = 'backlog.work'

  text(): string {
    return "- Backlog: The project's work items are in `backlog`. Claim an item before you change code for it. See `references/backlog.md`."
  }
}

export const backlogPod: PodSlot = {
  ...EMPTY_POD,
  prompts: [new BacklogFragment()],
  tools: (ctx) => [new BacklogTool(ctx)],
}
