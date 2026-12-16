import type { ReactNode } from 'react'

export type ShellPage = {
  url: string
  title: string
  label?: string
  description: string
  product: string
}

export type ShellTocItem = {
  url: string
  title: ReactNode
  depth: number
}
