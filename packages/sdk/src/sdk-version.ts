declare const __SDK_VERSION__: string | undefined

export const DEV_SDK_VERSION = '0.0.0-dev'

export const SDK_VERSION: string =
  typeof __SDK_VERSION__ === 'undefined' ? DEV_SDK_VERSION : __SDK_VERSION__
