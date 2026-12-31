export const isUrlRefused = async (url: string): Promise<boolean> => {
  try {
    const reply = await fetch(url, { headers: { range: 'bytes=0-0' } })
    return !reply.ok
  } catch {
    return false
  }
}
