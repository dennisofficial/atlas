export type PromptedPermission = { id: string; label: string }

export const PROMPTED_PERMISSIONS: readonly PromptedPermission[] = [
  { id: 'clipboard-read', label: 'Read the clipboard' },
  { id: 'display-capture', label: 'Share a screen or window' },
  { id: 'geolocation', label: 'Know your location' },
  { id: 'media', label: 'Use the camera and microphone' },
  { id: 'mediaKeySystem', label: 'Play protected media' },
  { id: 'midi', label: 'Use MIDI devices' },
  { id: 'midiSysex', label: 'Send MIDI system messages' },
  { id: 'notifications', label: 'Send notifications' },
  { id: 'pointerLock', label: 'Capture the pointer' },
  { id: 'speaker-selection', label: 'Choose output speakers' },
  { id: 'storage-access', label: 'Read its site data' },
  { id: 'top-level-storage-access', label: 'Read its site data on other sites' },
  { id: 'window-management', label: 'Manage windows' },
]

export const ALWAYS_ALLOWED_PERMISSIONS: readonly string[] = [
  'clipboard-sanitized-write',
  'fullscreen',
]

const LABELS = new Map(PROMPTED_PERMISSIONS.map((entry) => [entry.id, entry.label]))

export function permissionLabelOf(id: string): string {
  return LABELS.get(id) ?? id
}
