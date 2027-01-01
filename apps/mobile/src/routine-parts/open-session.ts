import { router } from 'expo-router'

import { sessionRouteOf } from '../routines/routine-routes'

export const handleOpenSession = (sessionId: string) => router.push(sessionRouteOf({ sessionId }))
