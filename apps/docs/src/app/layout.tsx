import type { Metadata } from 'next'
import { ThemeProvider } from 'next-themes'
import type { ReactNode } from 'react'
import { Header } from '../shell'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL('https://docs.byatlas.io'),
  title: { default: 'Atlas documentation', template: '%s | Atlas Docs' },
  description:
    'Use Atlas Cloud to run coding tasks or build your own agent with the Atlas Agent SDK.',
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
