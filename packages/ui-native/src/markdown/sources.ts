import type { ReactNode } from 'react'

export interface IMdImageArgs {
  source: string
  alt: string
}

export interface IMdFileArgs {
  source: string
  children: ReactNode
}

export interface IMarkdownSources {
  isCaptured?: (source: string) => boolean
  image?: (args: IMdImageArgs) => ReactNode
  file?: (args: IMdFileArgs) => ReactNode
}
