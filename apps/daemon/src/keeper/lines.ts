import { StringDecoder } from 'node:string_decoder'

type Writable = { write(data: Uint8Array): number; end(): void }

export class LineReader {
  private readonly decoder = new StringDecoder('utf8')
  private pending = ''

  constructor(private readonly onLine: (line: string) => void) {}

  push(bytes: Uint8Array): void {
    const parts = (this.pending + this.decoder.write(Buffer.from(bytes))).split('\n')
    this.pending = parts.pop() ?? ''
    for (const part of parts) this.onLine(part)
  }
}

export class LineWriter {
  private queue: Uint8Array[] = []

  constructor(private readonly socket: Writable) {}

  send(value: unknown): void {
    this.queue.push(Buffer.from(`${JSON.stringify(value)}\n`))
    if (this.queue.length === 1) this.flush()
  }

  flush(): void {
    for (;;) {
      const head = this.queue[0]
      if (head === undefined) return
      const written = Math.max(0, this.socket.write(head))
      if (written < head.length) {
        this.queue[0] = head.subarray(written)
        return
      }
      this.queue.shift()
    }
  }
}

export const parsedJson = (line: string): unknown => {
  try {
    return JSON.parse(line)
  } catch {
    return undefined
  }
}
