const MAP_TAG = '$map'
const SET_TAG = '$set'
const ESCAPE_TAG = '$esc'

const isPlain = (value: object): boolean => {
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

const collides = (value: object): boolean =>
  Object.hasOwn(value, MAP_TAG) || Object.hasOwn(value, SET_TAG) || Object.hasOwn(value, ESCAPE_TAG)

export const toWire = (value: unknown): unknown => {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(toWire)
  if (value instanceof Map) {
    return { [MAP_TAG]: [...value].map(([key, member]) => [toWire(key), toWire(member)]) }
  }
  if (value instanceof Set) return { [SET_TAG]: [...value].map(toWire) }
  const members = Object.fromEntries(
    Object.entries(value)
      .filter(([, member]) => member !== undefined)
      .map(([key, member]) => [key, toWire(member)]),
  )
  return collides(value) && isPlain(value) ? { [ESCAPE_TAG]: members } : members
}

const taggedArray = (value: object, tag: string): unknown[] | undefined => {
  const keys = Object.keys(value)
  if (keys.length !== 1 || keys[0] !== tag) return undefined
  const members = (value as Record<string, unknown>)[tag]
  return Array.isArray(members) ? members : undefined
}

export const fromWire = (value: unknown): unknown => {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(fromWire)
  const entries = taggedArray(value, MAP_TAG)
  if (entries !== undefined) {
    return new Map(
      entries.map((entry) => {
        const [key, member] = entry as [unknown, unknown]
        return [fromWire(key), fromWire(member)]
      }),
    )
  }
  const members = taggedArray(value, SET_TAG)
  if (members !== undefined) return new Set(members.map(fromWire))
  const keys = Object.keys(value)
  const escaped = keys.length === 1 && keys[0] === ESCAPE_TAG
  const source = escaped ? ((value as Record<string, object>)[ESCAPE_TAG] ?? {}) : value
  return Object.fromEntries(Object.entries(source).map(([key, member]) => [key, fromWire(member)]))
}
