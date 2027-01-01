import type { KpiFence } from '@dltech/atlas-core'
import React from 'react'

import { theme } from '../theme'
import { kpiRowsOf } from './kpi-rows'

const PLACEHOLDER = '▁▁▁▁▁▁▁▁  ▁▁▁▁'

const changeInkOf = (isGood: boolean | null): string => {
  if (isGood === null) return theme.meta
  return isGood ? theme.ok : theme.error
}

export function KpiLines(props: {
  reading: KpiFence
  width: number
  attached?: boolean
}): React.ReactNode {
  const { reading } = props

  return (
    <box flexDirection="column" flexShrink={0} marginBottom={props.attached === true ? 0 : 1}>
      {'pending' in reading
        ? Array.from({ length: reading.pending }, (_, index) => (
            <text key={index} fg={theme.rule} wrapMode="none">
              {PLACEHOLDER}
            </text>
          ))
        : kpiRowsOf({ kpis: reading.kpis, width: props.width }).map((row, index) => (
            <text key={index} wrapMode="none">
              <span fg={theme.body}>{row.label}</span>
              <span fg={theme.bright}>{row.value}</span>
              <span fg={theme.meta}>{row.trend}</span>
              <span fg={changeInkOf(reading.kpis[index]?.isGood ?? null)}>{row.change}</span>
              <span fg={theme.hint}>{row.target}</span>
            </text>
          ))}
    </box>
  )
}
