export const focusDesktopWindow = (host: object): void => {
  const bridge: unknown = Reflect.get(host, 'atlasDesktop')
  if (typeof bridge !== 'object' || bridge === null) return
  const focus: unknown = Reflect.get(bridge, 'focusWindow')
  if (typeof focus === 'function') focus.call(bridge)
}
