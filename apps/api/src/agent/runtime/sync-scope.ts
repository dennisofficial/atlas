import { randomUUID } from 'node:crypto'

export const syncScopeKeyOf = (what: string): string => `sync:${what}:${randomUUID().slice(0, 8)}`
