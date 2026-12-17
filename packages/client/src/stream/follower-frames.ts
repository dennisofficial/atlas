import type { PluginViewFold } from '@dltech/atlas-core'
import type { StreamServerMessage } from '@dltech/atlas-protocol'

import { frameFactsOf, type FrameFacts } from './derived-session-view'
import { acceptsView, adoptRewindable, viewSettlesCatchUp } from './follower-views'
import type { FollowedState } from './follower-state'
import { applyOverlayMessage, closeOverlayForEvents } from './overlay-store'
import { applyShellOutput } from './shell-tails'
import { appendToolOutput } from './tool-output-tails'

const SETUP_OUTPUT_TAIL_CHARS = 16_000

type ShellFrame = Extract<StreamServerMessage, { type: 'frame' }>['frame'] & {
  type: 'shell-output'
}

type OverlayMessage = Extract<
  StreamServerMessage,
  { type: 'overlay' | 'delta' | 'overlay-clear' | 'frame' }
>

type ToolOutputFrame = { callId: string; text: string }

export type FollowerFrames = {
  handleShellOutput(frame: ShellFrame): void
  handleSetupOutput(text: string): void
  handleToolOutput(frame: ToolOutputFrame): void
  handleView(message: Extract<StreamServerMessage, { type: 'view' }>): void
  handleOverlayMessage(message: OverlayMessage): void
}

export const createFollowerFrames = (args: {
  views?: readonly PluginViewFold[] | undefined
  innerOf: () => FollowedState
  commit: (next: FollowedState) => void
  onResnap(): void
}): FollowerFrames => {
  const { innerOf, commit } = args

  const handleShellOutput = (frame: ShellFrame): void => {
    const inner = innerOf()
    const shells = applyShellOutput({ shells: inner.shells, frame })
    if (shells !== inner.shells) commit({ ...inner, shells })
  }

  const handleSetupOutput = (text: string): void => {
    const inner = innerOf()
    commit({ ...inner, setupOutput: (inner.setupOutput + text).slice(-SETUP_OUTPUT_TAIL_CHARS) })
  }

  const handleToolOutput = (frame: ToolOutputFrame): void => {
    const inner = innerOf()
    const toolOutputs = appendToolOutput({
      outputs: inner.toolOutputs,
      callId: frame.callId,
      text: frame.text,
    })
    if (toolOutputs !== inner.toolOutputs) commit({ ...inner, toolOutputs })
  }

  const handleView = (message: Extract<StreamServerMessage, { type: 'view' }>): void => {
    if (message.name === 'prompts') {
      const inner = innerOf()
      const prompts = message.value.prompts
      if (inner.prompts === prompts) return
      commit({ ...inner, prompts })
      return
    }
    if (message.name !== 'session') return
    const inner = innerOf()
    const frame: FrameFacts = frameFactsOf(message.value)
    if (!acceptsView({ inner, at: message.at })) {
      commit({ ...inner, frame })
      return
    }
    const window = adoptRewindable({
      window: inner.window,
      views: args.views ?? [],
      pluginViews: message.value.pluginViews,
    })
    const live = viewSettlesCatchUp({ inner, at: message.at }) || inner.live
    commit({ ...inner, window, frame, live })
  }

  const handleOverlayMessage = (message: OverlayMessage): void => {
    const inner = innerOf()
    const applied = applyOverlayMessage({ state: inner.overlay, message })
    const overlay =
      message.type === 'overlay'
        ? closeOverlayForEvents({ state: applied.state, events: inner.window.events })
        : applied.state
    if (overlay === inner.overlay) return
    commit({ ...inner, overlay })
    if (applied.needsResnap) args.onResnap()
  }

  return {
    handleShellOutput,
    handleSetupOutput,
    handleToolOutput,
    handleView,
    handleOverlayMessage,
  }
}
