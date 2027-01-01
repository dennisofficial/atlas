import { BrowserActionError } from './browser-action-page.js'
import { SCOPED_OPTION_LIMIT } from './browser-cdp-ax-lines.js'
import { snapshotDataOf } from './browser-cdp-snapshot.js'
import { oneLine } from './browser-line.js'

const CLOSEST_LIMIT = 5

const SUGGESTION_LIMIT = 5

const DISTANCE_CAP = 240

export const hasLocatorOf = (input) =>
  typeof input?.role === 'string' || typeof input?.name === 'string'

const squash = (value) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

const describeOf = (input) => {
  if (typeof input?.name !== 'string') return squash(input?.role)
  return typeof input?.role === 'string'
    ? `${squash(input.role)} "${squash(input.name)}"`
    : `"${squash(input.name)}"`
}

const distanceOf = (left, right) => {
  if (left === right) return 0
  if (left.length === 0) return right.length
  if (right.length === 0) return left.length
  if (left.length * right.length > DISTANCE_CAP * DISTANCE_CAP) return DISTANCE_CAP
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row]
    for (let column = 1; column <= right.length; column += 1) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1
      current[column] = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + cost,
      )
    }
    previous = current
  }
  return previous[right.length]
}

const actionableOf = (data) =>
  Array.isArray(data?.items)
    ? data.items.filter(
        (item) => item !== null && typeof item === 'object' && typeof item.ref === 'string',
      )
    : []

const roleMatches = ({ item, role }) => role === undefined || squash(item.role) === squash(role)

const nameOf = (item) => squash(item.name)

const closestOf = ({ candidates, wanted }) =>
  candidates
    .map((item) => ({ item, distance: distanceOf(nameOf(item), wanted) }))
    .sort((left, right) => left.distance - right.distance)
    .slice(0, CLOSEST_LIMIT)

const labelOf = (item) => oneLine(item.line ?? `${item.role ?? 'control'} @${item.ref}`)

const noneMessageOf = ({ input, candidates }) => {
  const head = `Nothing on the page matches ${describeOf(input)}. Take a snapshot to see the controls.`
  if (candidates.length === 0) return head
  const closest = closestOf({ candidates, wanted: squash(input.name ?? input.role) })
    .map((entry) => `${labelOf(entry.item)}`)
    .join(', ')
  return `${head} Closest: ${closest}`
}

const severalMessageOf = ({ input, matches }) => {
  const listed = matches
    .slice(0, SUGGESTION_LIMIT)
    .map((item) => labelOf(item))
    .join(', ')
  return `Several controls match ${describeOf(input)}: ${listed}. Use a ref from the snapshot${typeof input.name === 'string' ? '' : ', or add a name'}.`
}

export class LocatorMissingError extends BrowserActionError {}

const nativeOptionsOf = (data) =>
  Array.isArray(data?.items) ? data.items.filter((item) => item?.selectOwner !== undefined) : []

const nativeMatchesOf = ({ input, options }) => {
  if (typeof input.role === 'string' && squash(input.role) !== 'option') return []
  if (typeof input.name !== 'string') return options
  const wanted = squash(input.name)
  const exact = options.filter((item) => nameOf(item) === wanted)
  return exact.length > 0 ? exact : options.filter((item) => nameOf(item).includes(wanted))
}

const selectOfferOf = ({ ref, role, name }) =>
  `ref ${ref} (${name === '' ? role : `${role} "${oneLine(name)}"`})`

const nativeMessageOf = (matches) => {
  const offers = [...new Set(matches.map((item) => selectOfferOf(item.selectOwner)))]
  const [only] = matches
  const text = matches.length === 1 ? `text "${oneLine(only.name)}"` : 'the label of the option'
  return `That option is in a native select, so it cannot be clicked. Use select with ${offers.slice(0, SUGGESTION_LIMIT).join(' or ')} and ${text}.`
}

const missingErrorOf = ({ input, candidates, options }) => {
  const native = nativeMatchesOf({ input, options })
  return new LocatorMissingError(
    native.length > 0 ? nativeMessageOf(native) : noneMessageOf({ input, candidates }),
  )
}

const resolveOf = ({ input, items, options }) => {
  const candidates = items.filter((item) => roleMatches({ item, role: input.role }))
  if (candidates.length === 0) throw missingErrorOf({ input, candidates: items, options })
  if (typeof input.name !== 'string') {
    if (candidates.length === 1) return candidates[0].ref
    throw new BrowserActionError(severalMessageOf({ input, matches: candidates }))
  }
  const wanted = squash(input.name)
  const exact = candidates.filter((item) => nameOf(item) === wanted)
  if (exact.length === 1) return exact[0].ref
  if (exact.length > 1) throw new BrowserActionError(severalMessageOf({ input, matches: exact }))
  const partial = candidates.filter((item) => nameOf(item).includes(wanted))
  if (partial.length === 1) return partial[0].ref
  if (partial.length > 1)
    throw new BrowserActionError(severalMessageOf({ input, matches: partial }))
  throw missingErrorOf({ input, candidates, options })
}

export const locatorRefOf = async ({ webContents, input, signal }) => {
  if (!hasLocatorOf(input)) return undefined
  if (signal?.aborted === true) throw new BrowserActionError('Cancelled')
  const data = await snapshotDataOf({ webContents, optionLimit: SCOPED_OPTION_LIMIT })
  return resolveOf({ input, items: actionableOf(data), options: nativeOptionsOf(data) })
}

export const locatorLabelOf = describeOf

const isGoneWait = (input) => input?.action === 'wait' && input?.gone === true

export const withLocatorRef = async ({ webContents, input, signal }) => {
  let ref
  try {
    ref = await locatorRefOf({ webContents, input, signal })
  } catch (error) {
    if (error instanceof LocatorMissingError && isGoneWait(input))
      return { ...input, locatorAbsent: true }
    throw error
  }
  if (ref === undefined) return input
  return { ...input, ref }
}
