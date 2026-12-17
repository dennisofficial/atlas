import type { ProfileAction, ProfileSnapshot } from './profile-types'

type ProfileChange = { profileId: string | null; error?: string }
type Listener = (change: ProfileChange) => void
export type ProfileBridge = {
  browserProfile: (
    request: { scope: string; sessionId: string } & (
      | { kind: 'read' }
      | (ProfileAction & { profileId: string })
    ),
  ) => Promise<ProfileSnapshot | { error: string } | null>
  onProfileChanged: (listener: Listener) => void
  offProfileChanged: (listener: Listener) => void
}

export function profileBridge(): ProfileBridge | undefined {
  if (typeof window === 'undefined') return undefined
  const bridge = Reflect.get(window, 'atlasDesktop') as Partial<ProfileBridge> | undefined
  if (
    typeof bridge?.browserProfile !== 'function' ||
    typeof bridge.onProfileChanged !== 'function' ||
    typeof bridge.offProfileChanged !== 'function'
  )
    return undefined
  return bridge as ProfileBridge
}

export function scopeOf({
  sessionId,
  project,
  groups,
}: {
  sessionId: string
  project: { id: string; name: string; groupId: string | null } | undefined
  groups: readonly { id: string; name: string }[]
}) {
  if (!project) return { scope: `session:${sessionId}`, scopeName: 'this session' }
  if (!project.groupId) return { scope: `project:${project.id}`, scopeName: project.name }
  const group = groups.find((candidate) => candidate.id === project.groupId)
  return { scope: `group:${project.groupId}`, scopeName: group?.name ?? 'this group' }
}
