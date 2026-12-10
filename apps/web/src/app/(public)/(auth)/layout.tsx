import type { ReactNode } from 'react'

import { AuthShell } from '@/features/auth/auth-shell'
import { ForgetCloudCache } from '@/features/auth/forget-cloud-cache'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <AuthShell>
      <ForgetCloudCache />
      {children}
    </AuthShell>
  )
}
