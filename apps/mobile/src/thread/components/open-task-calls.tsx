import { createContext, type ReactNode, useContext } from 'react'

const NO_OPEN_TASK_CALLS: ReadonlySet<string> = new Set()

const OpenTaskCallIdsContext = createContext<ReadonlySet<string>>(NO_OPEN_TASK_CALLS)

export const OpenTaskCallIdsProvider = ({
  ids,
  children,
}: {
  ids: ReadonlySet<string>
  children: ReactNode
}) => <OpenTaskCallIdsContext.Provider value={ids}>{children}</OpenTaskCallIdsContext.Provider>

export const useOpenTaskCallIds = (): ReadonlySet<string> => useContext(OpenTaskCallIdsContext)
