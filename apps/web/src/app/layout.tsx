import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'

import { BrowserCursor } from '@/features/desktop/browser-cursor'
import { BrowserOverlay } from '@/features/desktop/browser-overlay'
import { DesktopChrome } from '@/features/desktop/desktop-chrome'
import { AnalyticsProvider } from '@/lib/analytics/provider'

import './globals.css'

export const metadata: Metadata = {
  title: 'Atlas Cloud',
  description: 'Atlas Cloud',
  appleWebApp: { statusBarStyle: 'black-translucent' },
}

export const viewport: Viewport = {
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AnalyticsProvider />
        <DesktopChrome />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=Geist:wght@400;500;600;700&family=JetBrains+Mono:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap"
        />
        <div data-app-root style={{ display: 'contents' }}>
          {children}
        </div>
        <BrowserOverlay />
        <BrowserCursor />
      </body>
    </html>
  )
}
