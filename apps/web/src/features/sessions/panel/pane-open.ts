import {
  ESessionFileLinkKind,
  type SessionFileLinkTarget,
  sessionFileLinkTargetOf,
} from '@dltech/atlas-core'

import type { CheckoutOption } from '../checkouts/checkout-options'
import { ESessionFileKind, type SessionFileTarget } from './context-viewer-state'

export { checkoutPathOf, contextPathOf } from '@dltech/atlas-core'

export enum EPaneOpen {
  Changes = 'changes',
  File = 'file',
  Context = 'context',
}

export type PaneOpenRequest = {
  kind: EPaneOpen
  path: string
  id: number
}

const sessionFileTargetOfLink = (target: SessionFileLinkTarget): SessionFileTarget =>
  target.kind === ESessionFileLinkKind.Context
    ? { kind: ESessionFileKind.Context, path: target.path }
    : { kind: ESessionFileKind.Workspace, checkoutId: target.checkoutId, path: target.path }

export const sessionFileTargetOf = (args: {
  href: string
  sessionId: string
  options: readonly CheckoutOption[]
  selectedId: string | undefined
}): SessionFileTarget | undefined => {
  const target = sessionFileLinkTargetOf(args)
  return target === undefined ? undefined : sessionFileTargetOfLink(target)
}
