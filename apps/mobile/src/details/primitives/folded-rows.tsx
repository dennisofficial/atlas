import { Fragment, type ReactNode, useState } from 'react'

import { DetailsRowsToggle } from './details-rows-toggle'
import { foldedRowsOf, foldToggleLabelOf } from './folded-rows-model'

export const FoldedRows = <T,>({
  rows,
  minVisible,
  rowKey,
  render,
}: {
  rows: readonly T[]
  minVisible?: number
  rowKey: (row: T) => string
  render: (row: T) => ReactNode
}) => {
  const [expanded, setExpanded] = useState(false)
  const { visible, foldable } = foldedRowsOf({
    rows,
    expanded,
    ...(minVisible === undefined ? {} : { minVisible }),
  })
  const handleToggle = () => setExpanded((held) => !held)
  return (
    <>
      {visible.map((row) => (
        <Fragment key={rowKey(row)}>{render(row)}</Fragment>
      ))}
      {foldable ? (
        <DetailsRowsToggle
          label={foldToggleLabelOf({ expanded, total: rows.length })}
          expanded={expanded}
          onPress={handleToggle}
        />
      ) : null}
    </>
  )
}
