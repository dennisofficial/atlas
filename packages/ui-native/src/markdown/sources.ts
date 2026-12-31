import type { ReactNode } from 'react'

export interface IMdImageArgs {
  source: string
  alt: string
}

export interface IMdFileArgs {
  source: string
  children: ReactNode
}

export interface IMdMathArgs {
  source: string
  display: boolean
}

export interface IMarkdownSources {
  isCaptured?: (source: string) => boolean
  picture?: (args: IMdImageArgs) => ReactNode
  image?: (args: IMdImageArgs) => ReactNode
  math?: (args: IMdMathArgs) => ReactNode
  file?: (args: IMdFileArgs) => ReactNode
}
