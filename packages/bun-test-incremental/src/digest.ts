import { createHash } from 'node:crypto'

export function sha256(data: string | Buffer, length = 16) {
  return createHash('sha256').update(data).digest('hex').slice(0, length)
}
