import type { BrowserActionInput } from '@dltech/atlas-browser-engine'

export const linuxKeysOf = (input: BrowserActionInput): BrowserActionInput => {
  const { key } = input
  if (input.action !== 'press' || typeof key !== 'string') return input
  const parts = key.split('+')
  const base = parts.pop()
  if (!parts.includes('Meta')) return input
  const modifiers = new Set(parts.map((part) => (part === 'Meta' ? 'Control' : part)))
  return { ...input, key: [...modifiers, base].join('+') }
}
