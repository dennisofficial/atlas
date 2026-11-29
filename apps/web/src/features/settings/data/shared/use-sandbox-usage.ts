'use client'

import type { SandboxUsage } from '@dltech/atlas-wire/web'

import { api, cloudCall } from '@/lib/api-client'
import { useCloudQuery, type CloudQuery } from '@/lib/use-cloud-query'

const loadSandboxUsage = (): Promise<SandboxUsage> =>
  cloudCall(api.projectGroups.sandboxUsage.query())

export function useSandboxUsage(): CloudQuery<SandboxUsage> {
  return useCloudQuery({ key: 'sandbox-usage', load: loadSandboxUsage })
}
