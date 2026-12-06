import {
  ESkipReason,
  promptContextKey,
  type CompiledPrompt,
  type PromptContext,
  type PromptFragment,
  type PromptPart,
  type SkippedFragment,
} from '@dltech/atlas-core'

const compileFragments = (args: {
  fragments: readonly PromptFragment[]
  ctx: PromptContext
}): CompiledPrompt => {
  const parts: PromptPart[] = []
  const skipped: SkippedFragment[] = []

  for (const fragment of args.fragments) {
    if (!fragment.applies(args.ctx)) {
      skipped.push({ id: fragment.id, reason: ESkipReason.Condition })
      continue
    }

    const text = fragment.text(args.ctx).trim()
    if (text.length === 0) {
      skipped.push({ id: fragment.id, reason: ESkipReason.Empty })
      continue
    }

    parts.push({ id: fragment.id, text, chars: text.length })
  }

  if (parts.length === 0) return { blocks: [], parts, skipped }

  return { blocks: [{ text: parts.map((part) => part.text).join('\n\n') }], parts, skipped }
}

export class PromptFragmentRegistry {
  private readonly memo = new Map<string, CompiledPrompt>()

  constructor(private readonly fragments: readonly PromptFragment[]) {
    const ids = new Set<string>()
    for (const fragment of fragments) {
      if (ids.has(fragment.id)) {
        throw new Error(`two prompt fragments are registered as "${fragment.id}"`)
      }
      ids.add(fragment.id)
    }
  }

  compile(ctx: PromptContext): CompiledPrompt {
    const key = promptContextKey(ctx)
    const remembered = this.memo.get(key)
    if (remembered !== undefined) return remembered

    const compiled = compileFragments({ fragments: this.fragments, ctx })
    this.memo.set(key, compiled)
    return compiled
  }
}
