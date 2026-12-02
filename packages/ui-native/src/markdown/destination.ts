export type DefinitionMap = ReadonlyMap<string, string>

const findParenEnd = ({ text, from }: { text: string; from: number }) => {
  let level = 1
  for (let cursor = from; cursor < text.length; cursor++) {
    const char = text.charAt(cursor)
    if (char === '(') level++
    if (char === ')') level--
    if (level === 0) return cursor
  }
  return -1
}

const labelKey = (value: string): string => value.trim().toLowerCase()

const inlineDestination = ({ text, labelEnd }: { text: string; labelEnd: number }) => {
  if (text.charAt(labelEnd + 1) !== '(') return null
  const end = findParenEnd({ text, from: labelEnd + 2 })
  if (end < 0) return null
  const target = (
    text
      .slice(labelEnd + 2, end)
      .trim()
      .split(/\s+/)[0] ?? ''
  ).replace(/^<|>$/g, '')
  return { target, next: end + 1 }
}

export const destinationAt = ({
  text,
  labelEnd,
  label,
  definitions,
}: {
  text: string
  labelEnd: number
  label: string
  definitions: DefinitionMap
}) => {
  const inline = inlineDestination({ text, labelEnd })
  if (inline !== null) return inline
  if (text.charAt(labelEnd + 1) === '[') {
    const close = text.indexOf(']', labelEnd + 2)
    if (close < 0) return null
    const written = text.slice(labelEnd + 2, close).trim()
    const target = definitions.get(labelKey(written === '' ? label : written))
    return target === undefined ? null : { target, next: close + 1 }
  }
  const target = definitions.get(labelKey(label))
  return target === undefined ? null : { target, next: labelEnd + 1 }
}
