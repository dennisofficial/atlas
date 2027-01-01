import { Alert } from 'react-native'

export const failureMessageOf = (error: unknown): string =>
  error instanceof Error ? error.message : 'Try again.'

export const alertBacklogFailure = ({ title, error }: { title: string; error: unknown }) =>
  Alert.alert(title, failureMessageOf(error))

export const alertBacklogRefusal = ({ title, message }: { title: string; message: string }) =>
  Alert.alert(title, message)
