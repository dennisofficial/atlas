import type { Metadata } from 'next'
import { ThemeProvider } from 'next-themes'
import type { ReactNode } from 'react'
import { Header } from '../shell'
import { docsOrigin, home, socialMetadata } from '../social'
import './globals.css'

export const metadata: Metadata = {
  ...socialMetadata(home),
  metadataBase: new URL(docsOrigin),
  title: { default: home.title, template: '%s | Atlas Docs' },
  alternates: { canonical: '/' },
  icons: { icon: '/favicon.ico' },
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider
          attribute="class"
          enableSystem
          defaultTheme="system"
          disableTransitionOnChange
        >
          <Header />
          {children}
        </ThemeProvider>
      </body>
    </html>
  )
}
