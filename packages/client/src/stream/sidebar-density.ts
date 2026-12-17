export enum ESidebarDensity {
  Comfortable = 'comfortable',
  Compact = 'compact',
}

export const SIDEBAR_DENSITY_TITLE = 'Session density'

export const SIDEBAR_DENSITY_CHOICES: readonly { density: ESidebarDensity; label: string }[] = [
  { density: ESidebarDensity.Comfortable, label: 'Comfortable' },
  { density: ESidebarDensity.Compact, label: 'Compact' },
]

export const sidebarDensityOf = (stored: unknown): ESidebarDensity =>
  stored === ESidebarDensity.Compact ? ESidebarDensity.Compact : ESidebarDensity.Comfortable
