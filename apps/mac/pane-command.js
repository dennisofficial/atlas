import { validViewport } from './pane-emulation.js'
import { validHistory } from './pane-history.js'
import { validProfileId } from './pane-profile.js'

const DEFAULT_PANE_ID = 'default'
const SESSION_PREFIX = 'pane:'

export function paneTargetOf(command) {
  return typeof command.id === 'string' && command.id !== '' ? command.id : DEFAULT_PANE_ID
}

export function sessionIdOfPane(id) {
  if (typeof id !== 'string' || !id.startsWith(SESSION_PREFIX)) return undefined
  const rest = id.slice(SESSION_PREFIX.length)
  const last = rest.lastIndexOf(':')
  if (last <= 0) return undefined
  return rest.slice(0, last)
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

function validRect(rect) {
  return (
    typeof rect === 'object' &&
    rect !== null &&
    ['x', 'y', 'width', 'height'].every((key) => finiteNumber(rect[key])) &&
    rect.width >= 0 &&
    rect.height >= 0
  )
}

function validRadius(radius) {
  return radius === undefined || (finiteNumber(radius) && radius >= 0)
}

export function validCommand(command) {
  if (typeof command !== 'object' || command === null) return false
  if (command.id !== undefined && typeof command.id !== 'string') return false
  switch (command.kind) {
    case 'show':
      return (
        typeof command.url === 'string' &&
        validRect(command.rect) &&
        validRadius(command.radius) &&
        validViewport(command.viewport) &&
        (command.history === undefined || validHistory(command.history)) &&
        (command.profileId === undefined || validProfileId(command.profileId))
      )
    case 'hide':
    case 'back':
    case 'forward':
    case 'reload':
    case 'reloadIgnoringCache':
    case 'stop':
    case 'focus':
    case 'close':
    case 'stopFind':
      return true
    case 'closeSession':
      return typeof command.sessionId === 'string' && command.sessionId !== ''
    case 'setRect':
      return (
        validRect(command.rect) && validRadius(command.radius) && validViewport(command.viewport)
      )
    case 'navigate':
      return typeof command.url === 'string'
    case 'overlay':
      return (
        typeof command.open === 'boolean' &&
        (command.regions === undefined ||
          (command.open && Array.isArray(command.regions) && command.regions.every(validRect)))
      )
    case 'setObscured':
      return typeof command.obscured === 'boolean'
    case 'zoom':
      return ['in', 'out', 'reset'].includes(command.direction)
    case 'find':
      return (
        typeof command.text === 'string' &&
        command.text !== '' &&
        typeof command.forward === 'boolean' &&
        typeof command.next === 'boolean'
      )
    default:
      return false
  }
}
