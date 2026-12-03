export const hasWindow = false

export const isCJS = false

export const context = {
  window: null,
  document: null,
  os: 'unknown',
  path: (file: string) => file,
}
