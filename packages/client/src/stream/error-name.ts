const ERROR_NAME_MAX = 64

export const errorNameOf = (error: unknown): string => {
  if (typeof error !== 'object' || error === null) return 'unknown'
  const name: unknown = Reflect.get(error, 'name')
  return typeof name === 'string' ? name.slice(0, ERROR_NAME_MAX) : 'unknown'
}
