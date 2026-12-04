export const DAEMON_PORT = 47300

export const TERMINAL_SOCKET_PORT = 47301

export const DAEMON_PORT_ENV = 'ATLAS_DAEMON_PORT'

export const TERMINAL_SOCKET_PORT_ENV = 'ATLAS_TERMINAL_SOCKET_PORT'

export const WEB_ORIGINS_ENV = 'ATLAS_WEB_ORIGINS'

export const DEFAULT_WEB_ORIGINS = [
  'https://byatlas.io',
  'https://*.byatlas.dev',
  'http://localhost:*',
] as const

export const DAEMON_LINK_PROTOCOL_VERSION = 10

export const DAEMON_LINK_PROTOCOL_MIN_VERSION = 10

export const DAEMON_LINK_SCHEMA_HASH =
  '0bf4b8743548fcef6e3561953c7eac86cd96d5e9c2f1f96310079708cf0afb94'

export const DAEMON_PROTOCOL_HEADER = 'x-atlas-daemon-protocol'

export const DAEMON_MIN_PROTOCOL_HEADER = 'x-atlas-daemon-min-protocol'

export const DAEMON_BUNDLE_URL_ENV = 'ATLAS_DAEMON_BUNDLE_URL'

export const DAEMON_RESTART_HINT_ENV = 'ATLAS_DAEMON_RESTART_HINT'
