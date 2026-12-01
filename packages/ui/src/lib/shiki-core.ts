import { createHighlighterCore, type HighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'

import { SHIKI_ALIASES, SHIKI_LANGUAGES, type ShikiLanguage } from '#lib/shiki-languages'

export const SHIKI_THEMES = { light: 'github-light', dark: 'github-dark' } as const

export interface ILoadedLanguage {
  shiki: HighlighterCore
  lang: ShikiLanguage | 'ansi'
}

let highlighter: Promise<HighlighterCore> | undefined

export const getHighlighter = () => {
  highlighter ??= createHighlighterCore({
    themes: [import('shiki/themes/github-light.mjs'), import('shiki/themes/github-dark.mjs')],
    langs: [],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  })

  return highlighter
}

const isShikiLanguage = (name: string): name is ShikiLanguage => name in SHIKI_LANGUAGES

export function resolveLanguage(language: string): ShikiLanguage | 'ansi' | null {
  const name = language.toLowerCase()

  if (name === 'ansi') {
    return name
  }

  if (isShikiLanguage(name)) {
    return name
  }

  return SHIKI_ALIASES[name] ?? null
}

export async function loadLanguage(language: string): Promise<ILoadedLanguage | null> {
  const lang = resolveLanguage(language)

  if (lang === null) {
    return null
  }

  const shiki = await getHighlighter()

  if (lang !== 'ansi' && !shiki.getLoadedLanguages().includes(lang)) {
    await shiki.loadLanguage(SHIKI_LANGUAGES[lang])
  }

  return { shiki, lang }
}
