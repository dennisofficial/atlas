const SANDBOX_ABSOLUTE = /^sandbox:(?:\/\/)?(\/(?!\/).*)$/i

export const sandboxAliasPathOf = (value: string): string | undefined =>
  SANDBOX_ABSOLUTE.exec(value)?.[1]
