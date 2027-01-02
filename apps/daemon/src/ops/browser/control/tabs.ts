import { createHash, randomBytes } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'

import { SANDBOX_TAB_PREFIX } from '@dltech/atlas-protocol'
import { z } from 'zod'

const tabSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  targetId: z.string(),
  nextRef: z.int().positive().optional(),
})
const savedSchema = z.object({ browser: z.string(), tabs: z.array(tabSchema) })

export type SandboxTab = z.infer<typeof tabSchema>
type Saved = z.infer<typeof savedSchema>

const ID_BYTES = 3
const OWNER_ONLY = 0o600

export const browserKeyOf = (cdpUrl: string): string =>
  createHash('sha256').update(cdpUrl).digest('hex')

export class SandboxTabs {
  private browser = ''
  private tabs: SandboxTab[] = []
  private readonly gone = new Set<string>()
  private written: Promise<void> = Promise.resolve()
  private unsaved = false

  constructor(private readonly file: string) {}

  private async saved(): Promise<Saved | undefined> {
    try {
      return savedSchema.parse(JSON.parse(await readFile(this.file, 'utf8')))
    } catch {
      return undefined
    }
  }

  private save(): Promise<void> {
    this.unsaved = false
    const saved = JSON.stringify({ browser: this.browser, tabs: this.tabs } satisfies Saved)
    const draft = `${this.file}.tmp`
    this.written = this.written
      .then(async () => {
        await writeFile(draft, saved, { mode: OWNER_ONLY })
        await rename(draft, this.file)
      })
      .catch((error: unknown) => console.error(`the sandbox tabs were not saved: ${String(error)}`))
    return this.written
  }

  async bind(cdpUrl: string): Promise<void> {
    const browser = browserKeyOf(cdpUrl)
    if (browser === this.browser) return
    await this.written
    const saved = await this.saved()
    const known = saved?.browser === browser ? saved.tabs : []
    for (const tab of [...this.tabs, ...(saved?.tabs ?? [])]) {
      if (!known.some((kept) => kept.id === tab.id)) this.gone.add(tab.id)
    }
    this.browser = browser
    this.tabs = known
    await this.save()
  }

  async wasOpen(id: string): Promise<boolean> {
    if (this.gone.has(id) || this.tabs.some((tab) => tab.id === id)) return true
    return (await this.saved())?.tabs.some((tab) => tab.id === id) ?? false
  }

  lost(id: string): boolean {
    return this.gone.has(id)
  }

  find(args: { sessionId: string; id: string }): SandboxTab | undefined {
    return this.tabs.find((tab) => tab.id === args.id && tab.sessionId === args.sessionId)
  }

  byTarget(targetId: string): SandboxTab | undefined {
    return this.tabs.find((tab) => tab.targetId === targetId)
  }

  of(sessionId: string): SandboxTab[] {
    return this.tabs.filter((tab) => tab.sessionId === sessionId)
  }

  add(args: { sessionId: string; targetId: string }): string {
    const id = `${SANDBOX_TAB_PREFIX}${randomBytes(ID_BYTES).toString('hex')}`
    this.tabs = [...this.tabs, { ...args, id }]
    void this.save()
    return id
  }

  remove(targetId: string): void {
    this.tabs = this.tabs.filter((tab) => tab.targetId !== targetId)
    void this.save()
  }

  issued(args: { targetId: string; nextRef: number }): void {
    const tab = this.byTarget(args.targetId)
    if (tab === undefined || (tab.nextRef ?? 1) >= args.nextRef) return
    tab.nextRef = args.nextRef
    this.unsaved = true
  }

  commit(): Promise<void> {
    return this.unsaved ? this.save() : this.written
  }
}
