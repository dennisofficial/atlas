export type PodBotAccess =
  | { ok: true; token: string; permissions: Readonly<Record<string, string>> }
  | { ok: false; reason: string }

export type PodBot = {
  access(args: { repo: string }): Promise<PodBotAccess>
}
