const isRecord = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

type Merge = {
  original: unknown
  redacted: unknown
  accepts: (value: unknown) => boolean
}

const mergedRecord = (
  args: Merge & { original: Record<string, unknown>; redacted: Record<string, unknown> },
): Record<string, unknown> => {
  const out: Record<string, unknown> = { ...args.redacted }
  const reverted = new Set<string>()
  const keys = Object.keys(args.redacted)
  for (let pass = 0; pass <= keys.length; pass += 1) {
    if (args.accepts(out)) break
    for (const key of keys) {
      if (reverted.has(key)) continue
      if (!args.accepts({ ...out, [key]: args.original[key] })) continue
      out[key] = args.original[key]
      reverted.add(key)
    }
  }
  for (const key of keys) {
    if (reverted.has(key)) continue
    out[key] = merged({
      original: args.original[key],
      redacted: args.redacted[key],
      accepts: (value) => args.accepts({ ...out, [key]: value }),
    })
  }
  return out
}

const mergedArray = (
  args: Merge & { original: readonly unknown[]; redacted: readonly unknown[] },
): readonly unknown[] => {
  const out = [...args.redacted]
  return out.map((item, index) =>
    merged({
      original: args.original[index],
      redacted: item,
      accepts: (value) => {
        const next = [...out]
        next[index] = value
        return args.accepts(next)
      },
    }),
  )
}

const merged = (args: Merge): unknown => {
  if (args.accepts(args.redacted)) return args.redacted
  if (isRecord(args.original) && isRecord(args.redacted))
    return mergedRecord({ ...args, original: args.original, redacted: args.redacted })
  if (Array.isArray(args.original) && Array.isArray(args.redacted))
    return mergedArray({ ...args, original: args.original, redacted: args.redacted })
  return args.original
}

/**
 * Keep a redacted body only where the schema still accepts it. A redactor that also rewrites a
 * fixed value, such as a finish reason or a status, would otherwise drop the row from the log.
 */
export const fittedBodyOf = (args: {
  original: unknown
  redacted: unknown
  accepts: (value: unknown) => boolean
}): unknown => {
  if (args.accepts(args.original) && args.accepts(args.redacted)) return args.redacted
  if (!args.accepts(args.original)) return args.redacted
  return merged(args)
}
