export enum EJobKind {
  TestHealth = 'test-health',
  Dependencies = 'dependencies',
  Simplify = 'simplify',
  Docs = 'docs',
  ProductionErrors = 'production-errors',
  Database = 'database',
  Speed = 'speed',
  Custom = 'custom',
}

const KINDS: readonly string[] = Object.values(EJobKind)

const isJobKind = (raw: string): raw is EJobKind => KINDS.includes(raw)

export const jobKindOf = (raw: string | null | undefined): EJobKind | null => {
  if (raw === null || raw === undefined) return null
  return isJobKind(raw) ? raw : EJobKind.Custom
}
