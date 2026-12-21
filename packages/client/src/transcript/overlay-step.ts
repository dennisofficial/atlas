import { EBlockKind, readPartialJson, toCallId } from '@dltech/atlas-core'
import { EStreamBlockKind } from '@dltech/atlas-protocol'

import { EStepEnd, toStepId } from '../channel'
import type { OpenOverlay, OverlayBlock } from '../stream'
import type { InFlightStep, StepBlock } from './in-flight-steps'
import type { LiveToolCall } from '@dltech/atlas-tool-view'

const blockKindOf = (kind: EStreamBlockKind): EBlockKind | undefined => {
  switch (kind) {
    case EStreamBlockKind.ToolInput:
      return undefined
    case EStreamBlockKind.Text:
      return EBlockKind.Text
    case EStreamBlockKind.Reasoning:
      return EBlockKind.Reasoning
  }
}

const isToolInput = (block: OverlayBlock): boolean => block.kind === EStreamBlockKind.ToolInput

const stepBlocksOf = (blocks: readonly OverlayBlock[]): StepBlock[] =>
  blocks.flatMap((block) => {
    const kind = blockKindOf(block.kind)
    return kind === undefined ? [] : [{ id: block.block, kind, text: block.text }]
  })

const callsOf = (blocks: readonly OverlayBlock[]): LiveToolCall[] =>
  blocks.flatMap((block, index) => {
    if (!isToolInput(block) || block.tool === undefined) return []
    return [
      {
        callId: toCallId(block.block),
        name: block.tool,
        input: readPartialJson(block.text),
        at: null,
        precededByBlocks: blocks.slice(0, index).filter((before) => !isToolInput(before)).length,
      },
    ]
  })

export const overlayStepOf = (open: OpenOverlay | undefined): InFlightStep[] => {
  if (open === undefined) return []
  const { runId, step, attempt } = open.key
  return [
    {
      stepId: toStepId(`${runId}:${step}:${attempt}`),
      blocks: stepBlocksOf(open.blocks),
      calls: callsOf(open.blocks),
      end: open.ended ? EStepEnd.Completed : null,
      supersededBy: null,
      errorMessage: null,
    },
  ]
}
