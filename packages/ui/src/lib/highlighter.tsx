import * as React from 'react'
import type { GrammarState, HighlighterCore } from 'shiki/core'

import { loadLanguage, SHIKI_THEMES } from '#lib/shiki-core'
import type { ShikiLanguage } from '#lib/shiki-languages'

export { resolveLanguage } from '#lib/shiki-core'

export async function loadHighlighter(language: string) {
  const loaded = await loadLanguage(language)

  if (loaded === null) {
    return null
  }

  return highlighterOf(loaded)
}

function highlighterOf({ shiki, lang }: { shiki: HighlighterCore; lang: ShikiLanguage | 'ansi' }) {
  return {
    highlight(code: string, state?: GrammarState) {
      const tokenize = (text: string) =>
        shiki.codeToTokens(text, {
          lang,
          themes: { light: SHIKI_THEMES.light, dark: SHIKI_THEMES.dark },
          defaultColor: false,
          ...(state === undefined ? {} : { grammarState: state }),
        }).tokens

      const tokens =
        lang === 'ansi' ? code.split('\n').flatMap((line) => tokenize(line)) : tokenize(code)

      return {
        lines: tokens.map((line) =>
          line.map((token, index) => (
            <span
              key={index}
              style={token.htmlStyle as React.CSSProperties}
              className="text-(--shiki-light) dark:text-(--shiki-dark)"
            >
              {token.content}
            </span>
          )),
        ),
        state: shiki.getLastGrammarState(tokens),
      }
    },
  }
}

export async function highlightCode(code: string, language: string) {
  const highlighter = await loadHighlighter(language)

  return highlighter ? highlighter.highlight(code).lines : null
}
