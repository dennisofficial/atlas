import { OPERATOR_INPUT_TOOL, OPERATOR_SHELL_INPUT_TOOL } from '@dltech/atlas-core'
import type { PodSlot } from '@dltech/atlas-plugin-sdk'

import { OperatorInputFragment } from './fragment'
import { OperatorInputTool } from './input-tool'
import { OperatorShellInputTool } from './shell-input-tool'

export { OperatorInputFragment } from './fragment'
export { OperatorInputTool } from './input-tool'
export { OperatorShellInputTool } from './shell-input-tool'

export const OPERATOR_TOOLS = [OPERATOR_INPUT_TOOL, OPERATOR_SHELL_INPUT_TOOL] as const

export const operatorPod: PodSlot = {
  tools: () => [new OperatorInputTool(), new OperatorShellInputTool()],
  prompts: [new OperatorInputFragment()],
  childDeny: OPERATOR_TOOLS,
}
