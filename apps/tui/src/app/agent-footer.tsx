import React, { useMemo } from 'react'

import type { SessionViewOutput } from '@dltech/atlas-protocol'

import { useContextToneThresholds } from '../ui/context-tone-thresholds'
import { Footer } from '../ui/components/footer'
import { modelLabel } from '../ui/model-label'
import { footerContextOf } from './footer-model'
import { contextReadingOf } from './session-view'
import type { AgentModelReading } from './use-agent-model'

export function AgentFooter(props: {
  view: SessionViewOutput | undefined
  model: AgentModelReading | null
  width: number
}): React.ReactNode {
  const { view } = props
  const thresholds = useContextToneThresholds()
  const context = useMemo(
    () => ({
      ...footerContextOf({ reading: contextReadingOf(view), thresholds }),
      canRotate: false,
    }),
    [thresholds, view],
  )

  return (
    <Footer
      width={props.width}
      model={props.model === null ? '' : modelLabel(props.model.ref)}
      effort={props.model?.effort ?? null}
      fast={props.model?.fast ?? false}
      context={context}
    />
  )
}
