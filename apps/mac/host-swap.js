export async function swapHost({ current, webRoot, start, show }) {
  await current?.stop()
  const next = start(webRoot)
  try {
    await show(await next.page)
    return { host: next, swapped: true }
  } catch (error) {
    await next.stop()
    if (current === undefined) throw error
    const restored = start(current.webRoot)
    await show(await restored.page)
    return { host: restored, swapped: false, error }
  }
}
