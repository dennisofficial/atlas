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

export const DAEMON_LINK_PROTOCOL_VERSION = 17

export const DAEMON_LINK_PROTOCOL_MIN_VERSION = 17

export const DAEMON_LINK_SCHEMA_HASH =
  'c54e24a5f385a9625c21e0ca5c29a129f0f3ad6c00b15d7299f77377e06f8bff'

export const DAEMON_PROTOCOL_HEADER = 'x-atlas-daemon-protocol'

export const DAEMON_MIN_PROTOCOL_HEADER = 'x-atlas-daemon-min-protocol'

export const DAEMON_BUNDLE_URL_ENV = 'ATLAS_DAEMON_BUNDLE_URL'

export const DAEMON_RESTART_HINT_ENV = 'ATLAS_DAEMON_RESTART_HINT'
