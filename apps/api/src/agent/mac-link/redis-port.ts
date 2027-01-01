export type MacRelayRedis = {
  get(key: string): Promise<string | null>
  set(key: string, value: string, mode: 'EX', ttlSeconds: number): Promise<unknown>
  del(key: string): Promise<number>
  sadd(key: string, member: string): Promise<number>
  smembers(key: string): Promise<string[]>
  expire(key: string, ttlSeconds: number): Promise<number>
  publish(channel: string, message: string): Promise<number>
  subscribe(...channels: string[]): Promise<unknown>
  unsubscribe(channel: string): Promise<unknown>
  on(event: 'ready' | 'error' | 'message', listener: (...args: never[]) => void): unknown
  quit(): Promise<unknown>
  disconnect(): void
}
