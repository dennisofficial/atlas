export const oneRunAtATime = () => {
  const running = new Set<string>()
  return async ({ key, request }: { key: string; request: () => Promise<void> }): Promise<void> => {
    if (running.has(key)) return
    running.add(key)
    try {
      await request()
    } finally {
      running.delete(key)
    }
  }
}
