import type { BrowserActed } from '@dltech/atlas-protocol'

export type DownloadNotice = { sessionId: string | undefined; line: string }

const KEPT = 20

export class DownloadNotices {
  private pending: DownloadNotice[] = []

  add(notice: DownloadNotice): void {
    this.pending = [...this.pending, notice].slice(-KEPT)
  }

  appendTo(args: { result: BrowserActed; sessionId: string }): BrowserActed {
    const isMine = (notice: DownloadNotice): boolean =>
      notice.sessionId === undefined || notice.sessionId === args.sessionId
    const mine = this.pending.filter(isMine)
    if (mine.length === 0) return args.result
    this.pending = this.pending.filter((notice) => !isMine(notice))
    const lines = ['Downloads:', ...mine.map((notice) => `- ${notice.line}`)]
    const message = [args.result.message, ...lines].filter((line) => line !== '').join('\n')
    return { ...args.result, message }
  }
}
