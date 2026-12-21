/**
 * One renderer per SHAPE of output, chosen by the classification.
 *
 * The point of classifying before rendering is that an opened call stops being a wall of stdout. A
 * search shows its matches as matches, a plan shows its checklist, a test run shows its tally, and
 * only genuinely unstructured output falls through to dim lines.
 */

import React from 'react'

import type { ToolCall } from '../../../store'
import { EDetail, toolViewOf, type ToolView } from '@dltech/atlas-client/transcript'
import { NOT_EXPANDABLE, type Expander } from './more-toggle'
import {
  Diff,
  DIFF_CONTEXT,
  DIFF_INSET,
  FileRead,
  Matches,
  Output,
  Paths,
  Plan,
  Reason,
  Tests,
} from './tool-detail-shapes'
import { ToolCreatedFile } from './tool-created-file'
import { ToolImage } from './tool-image'
import { ToolTerminal } from './tool-terminal'
import { ToolPage, ToolResults } from './tool-web'

export { DIFF_CONTEXT, DIFF_INSET }

export function ToolDetail(props: {
  detail?: EDetail
  view?: ToolView
  call: ToolCall
  inner: number
  cwd: string
  expand?: Expander
}): React.ReactNode {
  const expand = props.expand ?? NOT_EXPANDABLE
  const kind =
    props.view?.detail.kind ?? props.detail ?? toolViewOf({ call: props.call }).detail.kind
  if (kind === EDetail.None) return null
  if (kind === EDetail.Diff) {
    return <Diff call={props.call} inner={props.inner} cwd={props.cwd} />
  }
  if (kind === EDetail.Created) {
    return <ToolCreatedFile call={props.call} inner={props.inner} cwd={props.cwd} expand={expand} />
  }
  if (kind === EDetail.Reason) {
    return <Reason call={props.call} inner={props.inner} expand={expand} />
  }
  if (kind === EDetail.Image) {
    return <ToolImage call={props.call} inner={props.inner} cwd={props.cwd} expand={expand} />
  }
  if (kind === EDetail.File) {
    return <FileRead call={props.call} inner={props.inner} cwd={props.cwd} expand={expand} />
  }
  if (kind === EDetail.Matches) {
    return <Matches call={props.call} inner={props.inner} expand={expand} />
  }
  if (kind === EDetail.Paths) {
    return <Paths call={props.call} inner={props.inner} cwd={props.cwd} expand={expand} />
  }
  if (kind === EDetail.Page) {
    return <ToolPage call={props.call} inner={props.inner} expand={expand} />
  }
  if (kind === EDetail.Results) {
    return <ToolResults call={props.call} inner={props.inner} expand={expand} />
  }
  if (kind === EDetail.Terminal) {
    return <ToolTerminal call={props.call} inner={props.inner} expand={expand} />
  }
  if (kind === EDetail.Plan) return <Plan call={props.call} inner={props.inner} />
  if (kind === EDetail.Tests) {
    return <Tests call={props.call} inner={props.inner} expand={expand} />
  }
  return <Output call={props.call} inner={props.inner} expand={expand} />
}
