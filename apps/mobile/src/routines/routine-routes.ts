import type { Href } from 'expo-router'

export const routineDetailRouteOf = ({ routineId }: { routineId: string }): Href => ({
  pathname: '/routines/[routineId]',
  params: { routineId },
})

export const NEW_ROUTINE_ROUTE: Href = '/routine-form'

export const newRoutineRouteOf = (): Href => NEW_ROUTINE_ROUTE

export const editRoutineRouteOf = ({ routineId }: { routineId: string }): Href => ({
  pathname: '/routine-form',
  params: { routineId },
})

export const ROUTINE_TIMEZONE_ROUTE: Href = '/routine-form/timezone'

export const sessionRouteOf = ({ sessionId }: { sessionId: string }): Href => ({
  pathname: '/sessions/[id]',
  params: { id: sessionId },
})
