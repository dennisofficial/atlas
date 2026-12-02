export function trustedWindowOf({ sender, windowOf }) {
  const win = windowOf(sender)
  if (win === undefined || win === null) return undefined
  return win.webContents === sender ? win : undefined
}

export function paneCommandOf(request) {
  if (typeof request !== 'object' || request === null) return null
  const nested = Reflect.get(request, 'command')
  if (typeof nested !== 'object' || nested === null) return request
  const id = Reflect.get(request, 'id')
  return typeof id === 'string' ? { ...nested, id } : { ...nested }
}
