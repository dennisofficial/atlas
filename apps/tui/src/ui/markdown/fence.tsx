import { isKpiLanguage, kpiFenceOf } from '@dltech/atlas-core'
import React from 'react'

import { FencedBlock } from './fenced-block'
import { KpiLines } from './kpi-lines'

export function Fence(
  props: React.ComponentProps<typeof FencedBlock> & { closed: boolean },
): React.ReactNode {
  const { closed, ...block } = props
  const reading = isKpiLanguage(block.language)
    ? kpiFenceOf({ source: block.source, closed })
    : null

  if (reading === null) return <FencedBlock {...block} />

  return (
    <KpiLines
      reading={reading}
      width={block.width}
      {...(block.attached === undefined ? {} : { attached: block.attached })}
    />
  )
}
