import { readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { z } from 'zod'

const entrySchema = z.strictObject({
  etag: z.string().min(1),
  mode: z.number().int(),
  stamp: z.string().nullable(),
  fromElsewhere: z.boolean(),
})

const stateSchema = z.strictObject({
  root: z.string().min(1),
  rootId: z.string().min(1),
  snapshot: z.string().nullable(),
  entries: z.record(z.string(), entrySchema),
})

export type BaselineEntry = z.infer<typeof entrySchema>
type BaselineState = z.infer<typeof stateSchema>

const fileOf = (home: string): string => join(home, 'folder', 'baseline.json')

const storedStateOf = (home: string): BaselineState | undefined => {
  try {
    const parsed = stateSchema.safeParse(JSON.parse(readFileSync(fileOf(home), 'utf8')))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

export const storedRootOf = (home: string): string | undefined => storedStateOf(home)?.root

export class Baseline {
  private readonly entries: Map<string, BaselineEntry>
  private saving: Promise<void> = Promise.resolve()
  snapshot: string | null

  private constructor(
    private readonly args: {
      home: string
      root: string
      rootId: string
      state: BaselineState | undefined
    },
  ) {
    this.entries = new Map(Object.entries(args.state?.entries ?? {}))
    this.snapshot = args.state?.snapshot ?? null
  }

  static open(args: { home: string; root: string; rootId: string }): Baseline {
    const stored = storedStateOf(args.home)
    if (stored?.root !== args.root) return new Baseline({ ...args, state: undefined })
    const state = stored.rootId === args.rootId ? stored : { ...stored, entries: {} }
    return new Baseline({ ...args, state })
  }

  get rootId(): string {
    return this.args.rootId
  }

  get(path: string): BaselineEntry | undefined {
    return this.entries.get(path)
  }

  paths(): readonly string[] {
    return [...this.entries.keys()]
  }

  set({ path, ...entry }: BaselineEntry & { path: string }): void {
    this.entries.set(path, entry)
  }

  drop(path: string): void {
    this.entries.delete(path)
  }

  save(): Promise<void> {
    const next = this.saving.then(() => this.write())
    this.saving = next.catch(() => undefined)
    return next
  }

  private async write(): Promise<void> {
    const file = fileOf(this.args.home)
    const state: BaselineState = {
      root: this.args.root,
      rootId: this.args.rootId,
      snapshot: this.snapshot,
      entries: Object.fromEntries(this.entries),
    }
    await mkdir(dirname(file), { recursive: true })
    const staged = `${file}.tmp`
    await writeFile(staged, JSON.stringify(state), { mode: 0o600 })
    await rename(staged, file)
  }
}
