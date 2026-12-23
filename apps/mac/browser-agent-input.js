const pointing = new WeakSet()
const pressing = new WeakMap()

export const isAgentInput = ({ contents, input }) =>
  input.type.startsWith('mouse')
    ? pointing.has(contents)
    : pressing.has(contents) && pressing.get(contents) === input.key

export const asAgentPointer = async ({ contents, send }) => {
  pointing.add(contents)
  try {
    return await send()
  } finally {
    pointing.delete(contents)
  }
}

export const asAgentKey = async ({ contents, key, send }) => {
  pressing.set(contents, key)
  try {
    return await send()
  } finally {
    pressing.delete(contents)
  }
}
