export type MacRelayRedis = {
  get(key: string): Promise<string | null>
  set(key: string, value: string, mode: 'EX', ttlSeconds: number): Promise<unknown>
  eval(script: string, numKeys: number, ...keysThenArgs: (string | number)[]): Promise<unknown>
  smembers(key: string): Promise<string[]>
  publish(channel: string, message: string): Promise<number>
  subscribe(...channels: string[]): Promise<unknown>
  unsubscribe(channel: string): Promise<unknown>
  on(event: 'ready' | 'error' | 'message', listener: (...args: never[]) => void): unknown
  quit(): Promise<unknown>
  disconnect(): void
}
