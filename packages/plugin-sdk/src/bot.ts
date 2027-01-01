export type PodBotAccess =
  | { ok: true; token: string; permissions: Readonly<Record<string, string>> }
  | { ok: false; reason: string }

/** The Atlas GitHub App's bot, present only in a session whose publisher it is. */
export type PodBot = {
  access(args: { repo: string }): Promise<PodBotAccess>
}
