import { createContext, useContext } from 'react'

import type { MdLinkPress } from './link-press'

export const MdLinkPressContext = createContext<MdLinkPress | undefined>(undefined)

export const useMdLinkPress = (): MdLinkPress | undefined => useContext(MdLinkPressContext)
