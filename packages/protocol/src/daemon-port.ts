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

export const DAEMON_LINK_PROTOCOL_VERSION = 14

export const DAEMON_LINK_PROTOCOL_MIN_VERSION = 14

export const DAEMON_LINK_SCHEMA_HASH =
  '9f58f44d6c644ab9a049c180ccc358eb8794901b869ccf8c8d9a76faad66376e'

export const DAEMON_PROTOCOL_HEADER = 'x-atlas-daemon-protocol'

export const DAEMON_MIN_PROTOCOL_HEADER = 'x-atlas-daemon-min-protocol'

export const DAEMON_BUNDLE_URL_ENV = 'ATLAS_DAEMON_BUNDLE_URL'

export const DAEMON_RESTART_HINT_ENV = 'ATLAS_DAEMON_RESTART_HINT'
