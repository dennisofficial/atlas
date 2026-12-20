type Unrefable = { unref?: () => void }

/** Drop a child process handle from the event loop, so a finished program can exit. */
export const unrefOf = (handle: unknown): void => {
  if (handle === null || typeof handle !== 'object') return
  const unref = (handle as Unrefable).unref
  if (typeof unref === 'function') unref.call(handle)
}
