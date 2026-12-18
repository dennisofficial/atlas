import type { invoke } from './support'

export const repoTree = (
  extra: Record<string, { kind: 'file'; text: string } | { kind: 'dir' }> = {},
) => ({
  '/repo/.agents/skills': { kind: 'dir' as const },
  '/repo/.agents/skills/alpha': { kind: 'dir' as const },
  '/repo/.agents/skills/alpha/SKILL.md': {
    kind: 'file' as const,
    text: '---\nname: alpha\ndescription: does alpha\nwhen_to_use: alpha work\n---\n\nrun $1 with $ARGUMENTS',
  },
  '/repo/.agents/skills/alpha/references/one.md': { kind: 'file' as const, text: 'reference one' },
  ...extra,
})

export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

export const imagePartOf = (outcome: Awaited<ReturnType<typeof invoke>>) =>
  outcome.ok ? outcome.modelParts?.find((part) => part.type === 'image') : undefined
