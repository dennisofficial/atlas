import { createBrowserDownloads } from './browser-downloads.js'
import { createBrowserLibrary } from './browser-library.js'
import { applyPanePermissions } from './pane-permissions.js'
import { DEFAULT_PROFILE_ID, partitionOfProfile, validProfileId } from './pane-profile.js'

const DEFAULT_PROFILE = { id: DEFAULT_PROFILE_ID, name: 'Default' }
const INDEX = 'profiles'
const SESSIONS = 'sessions'
const MAX_REMEMBERED_SESSIONS = 500

const emptyDirectory = () => ({ profiles: [DEFAULT_PROFILE], assignments: {}, overrides: {} })

function selectionOf({ directory, request }) {
  const { assignments, overrides } = directory
  const { sessionId, scope } = request
  const assigned = assignments[scope] ?? DEFAULT_PROFILE_ID
  if (scope.startsWith('session:')) return { profileId: assigned }
  const profileId = overrides[JSON.stringify([scope, sessionId])] ?? assigned
  return { profileId, defaultId: assigned }
}

function updateDirectory({ directory, request }) {
  const { kind, scope, profileId } = request
  let profiles = directory.profiles
  let id = request.id
  if (kind === 'create' || kind === 'rename') {
    const name = typeof request.name === 'string' ? request.name.trim() : ''
    if (!name || name.length > 60) throw new Error('Enter a profile name of up to 60 characters.')
    id = kind === 'create' ? crypto.randomUUID() : profileId
    if (profiles.some((p) => p.id !== id && p.name.toLowerCase() === name.toLowerCase()))
      throw new Error('That profile name is already in use.')
    profiles =
      kind === 'create'
        ? [...profiles, { id, name }]
        : profiles.map((p) => (p.id === id ? { id, name } : p))
  }
  if (!profiles.some((p) => p.id === id)) throw new Error('Unknown browser profile.')
  if (kind === 'rename') return { ...directory, profiles }
  const assignments = { ...directory.assignments }
  const overrides = { ...directory.overrides }
  const key = JSON.stringify([scope, request.sessionId])
  if (kind === 'assign' || scope.startsWith('session:')) {
    assignments[scope] = id
    delete overrides[key]
  } else if (id === (assignments[scope] ?? DEFAULT_PROFILE_ID)) {
    delete overrides[key]
  } else {
    overrides[key] = id
  }
  return { profiles, assignments, overrides }
}

function createProfile({ session, initial, requestPermission, reveal, changed }) {
  const library = createBrowserLibrary({ initial, changed })
  const permissions = applyPanePermissions({
    session,
    requestPermission,
    initial: initial.permissions,
    changed,
  })
  const downloads = createBrowserDownloads({ session, initial: initial.downloads, reveal, changed })

  const action = (request) => {
    if (request.kind === 'permission') return permissions.set(request)
    if (request.kind !== 'download') return library.action(request)
    const result = downloads.action(request)
    if (!result.ok) throw new Error(result.message)
  }
  return {
    action,
    track: library.track,
    snapshot: () => ({
      ...library.snapshot(),
      permissions: permissions.list(),
      downloads: downloads.list(),
    }),
  }
}

export function createBrowserProfiles({
  read,
  write,
  sessionOf,
  setupSession,
  requestPermission,
  reveal,
  changed,
}) {
  const active = new Map()
  const pending = new Map()
  let directory
  let scopes

  const directoryNow = () => (directory ??= read(INDEX) ?? emptyDirectory())
  const scopesNow = () => (scopes ??= new Map(Object.entries(read(SESSIONS) ?? {})))

  const rememberScope = ({ sessionId, scope }) => {
    try {
      const known = scopesNow()
      if (known.get(sessionId) === scope) return
      known.delete(sessionId)
      known.set(sessionId, scope)
      if (known.size > MAX_REMEMBERED_SESSIONS) known.delete(known.keys().next().value)
      write({ key: SESSIONS, data: Object.fromEntries(known) })
    } catch (error) {
      console.error('[browser] Could not remember the session profile', error)
    }
  }

  const signInProfileOf = ({ sessionId, liveProfileId }) => {
    const { profiles } = directoryNow()
    const scope = scopesNow().get(sessionId)
    const chosen =
      scope === undefined
        ? undefined
        : selectionOf({ directory, request: { sessionId, scope } }).profileId
    const only = profiles.length === 1 ? profiles[0].id : undefined
    const id = chosen ?? liveProfileId ?? only
    return profiles.find((profile) => profile.id === id)
  }

  const save = (id) => {
    clearTimeout(pending.get(id))
    pending.delete(id)
    write({ key: id, data: active.get(id).snapshot() })
  }
  const flush = () => {
    for (const id of pending.keys()) save(id)
  }
  const schedule = (id) => {
    if (pending.has(id)) return
    pending.set(
      id,
      setTimeout(() => {
        try {
          save(id)
          changed(id)
        } catch (error) {
          console.error('[browser] Could not save browser data', error)
          changed(id, 'Could not save browser data on this Mac.')
        }
      }, 150),
    )
  }

  const prepareProfile = ({ profileId }) => {
    if (!validProfileId(profileId)) throw new Error('Invalid profile.')
    const previous = active.get(profileId)
    if (previous !== undefined) return previous
    const initial = read(profileId) ?? {}
    const session = sessionOf(partitionOfProfile(profileId))
    setupSession(session)
    const profile = createProfile({
      session,
      initial,
      requestPermission,
      reveal,
      changed: () => schedule(profileId),
    })
    active.set(profileId, profile)
    return profile
  }

  const handle = (request) => {
    const { scope, kind } = request
    if (typeof scope !== 'string' || !/^(group|project|session):.+$/.test(scope))
      throw new Error('Invalid browser scope.')
    if (typeof request.sessionId !== 'string' || !request.sessionId)
      throw new Error('Invalid session.')
    directoryNow()
    rememberScope(request)
    let selection = selectionOf({ directory, request })
    const { profileId } = selection
    if (kind !== 'read' && request.profileId !== profileId)
      throw new Error('The browser profile changed. Try again.')
    if (['create', 'select', 'assign', 'rename'].includes(kind)) {
      const next = updateDirectory({ directory, request })
      selection = selectionOf({ directory: next, request })
      prepareProfile(selection)
      write({ key: INDEX, data: next })
      directory = next
      changed(null)
    } else if (kind !== 'read') {
      prepareProfile({ profileId }).action(request)
      if (pending.has(profileId)) {
        save(profileId)
        changed(profileId)
      }
    }
    const profile = prepareProfile(selection)
    return { ...selection, profiles: directory.profiles, ...profile.snapshot() }
  }

  return {
    handle,
    flush,
    prepareProfile,
    signInProfileOf,
    trackPage: ({ profileId, contents }) => prepareProfile({ profileId }).track(contents),
  }
}
