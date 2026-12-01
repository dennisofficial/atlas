import { loadLanguage, SHIKI_THEMES } from '#lib/shiki-core'

export interface ICodeToken {
  text: string
  color: string | null
}

export type CodeTokenLines = readonly (readonly ICodeToken[])[]

interface IHighlightArgs {
  code: string
  language: string | undefined
  dark: boolean
}

export async function highlightTokens({
  code,
  language,
  dark,
}: IHighlightArgs): Promise<CodeTokenLines | null> {
  if (language === undefined) {
    return null
  }

  const loaded = await loadLanguage(language).catch(() => null)

  if (loaded === null || loaded.lang === 'ansi') {
    return null
  }

  try {
    const { tokens } = loaded.shiki.codeToTokens(code, {
      lang: loaded.lang,
      theme: dark ? SHIKI_THEMES.dark : SHIKI_THEMES.light,
    })

    return tokens.map((line) =>
      line.map((token) => ({ text: token.content, color: token.color ?? null })),
    )
  } catch {
    return null
  }
}
