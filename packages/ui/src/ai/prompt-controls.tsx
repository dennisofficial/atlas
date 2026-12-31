import type { ReactNode } from 'react'

import { InputGroup, InputGroupAddon } from '#components/input-group'

export function PromptControlsRow({ children }: { children?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 items-center [&>[data-size=sm]]:px-1.5">{children}</div>
  )
}

export function PromptControls({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <InputGroup focus="caret" aria-label={label}>
      <InputGroupAddon align="block-end">
        <PromptControlsRow>{children}</PromptControlsRow>
      </InputGroupAddon>
    </InputGroup>
  )
}
