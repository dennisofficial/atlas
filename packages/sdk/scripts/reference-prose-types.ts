export type ReferenceEntryProse = {
  readonly name: string
  readonly summary?: string | undefined
  readonly members?: Readonly<Record<string, string>> | undefined
  readonly exampleFile?: string | undefined
}

export type ReferenceGroupProse = {
  readonly title: string
  readonly intro: string
  readonly entries: readonly ReferenceEntryProse[]
}
