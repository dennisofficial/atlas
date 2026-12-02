import { useSyncExternalStore } from 'react'

import { lastBarRoom, subscribeBarRoom } from './bar-room'

export const useBarRoom = () => useSyncExternalStore(subscribeBarRoom, lastBarRoom)
