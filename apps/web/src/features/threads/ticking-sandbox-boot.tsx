'use client'

import { bootViewAt, type BootView } from '@dltech/atlas-client/session'
import { SandboxBoot } from '@dltech/atlas-ui/ai/sandbox-boot'

import { useNowEvery } from './data/use-now'
import { sandboxBootPropsOf } from './sandbox-boot-props'

const BOOT_TICK_MS = 100

export function TickingSandboxBoot({ view, onRetry }: { view: BootView; onRetry?: () => void }) {
  const { startedAtMs } = view
  const now = useNowEvery({
    enabled: startedAtMs !== undefined,
    tickMs: BOOT_TICK_MS,
  })
  return (
    <SandboxBoot
      {...sandboxBootPropsOf(bootViewAt({ view, now }))}
      {...(onRetry ? { onRetry } : {})}
    />
  )
}
