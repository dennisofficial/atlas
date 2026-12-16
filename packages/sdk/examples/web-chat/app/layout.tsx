import type { ReactNode } from 'react'

export const metadata = { title: 'Trip planner' }

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ font: '1rem/1.5 system-ui', color: '#343434' }}>{children}</body>
    </html>
  )
}
