const ERROR_NAME_MAX = 64
// expo-sqlite rejects with code ERR_INTERNAL_SQLITE_ERROR and a message holding "Error code <n>: ...":
// https://github.com/expo/expo/blob/main/packages/expo-sqlite/ios/SQLiteResult.swift
const SQLITE_RESULT_CODE = /Error code (\d+)/

const stringField = (error: object, field: string): string | undefined => {
  const value: unknown = Reflect.get(error, field)
  return typeof value === 'string' ? value : undefined
}

const sqliteResultCodeOf = (error: object): string | undefined =>
  SQLITE_RESULT_CODE.exec(stringField(error, 'message') ?? '')?.[1]

export const errorNameOf = (error: unknown): string => {
  if (typeof error !== 'object' || error === null) return 'unknown'
  const code = stringField(error, 'code')
  if (code === undefined) return (stringField(error, 'name') ?? 'unknown').slice(0, ERROR_NAME_MAX)
  const resultCode = sqliteResultCodeOf(error)
  const named = resultCode === undefined ? code : `${code}:${resultCode}`
  return named.slice(0, ERROR_NAME_MAX)
}
