import type { Href } from 'expo-router'

export const routineDetailRouteOf = ({ routineId }: { routineId: string }): Href => ({
  pathname: '/routines/[routineId]',
  params: { routineId },
})

export const sessionRouteOf = ({ sessionId }: { sessionId: string }): Href => ({
  pathname: '/sessions/[id]',
  params: { id: sessionId },
})
