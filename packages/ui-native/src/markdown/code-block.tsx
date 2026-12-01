import { type CodeTokenLines } from '@dltech/atlas-ui/lib/highlight-tokens'
import { Check, Copy } from 'lucide-react-native'
import { Fragment, useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'

import { Button, EButtonSize, EButtonVariant } from '../button'
import { withAlpha } from '../color'
import { Text } from '../text'
import { EFontFamily, ETextRole, ETextTone, RELAXED_LEADING } from '../text-style'
import { useIsDark, useTheme } from '../use-theme'
import { copyLabelOf, createCopyFeedback } from './code-copy'
import {
  cachedHighlightsOf,
  highlightKeyOf,
  type IHighlightResult,
  shouldHighlight,
  tokensForRequest,
} from './code-highlight'
import { styles } from './styles'

export interface IMdCodeBlock {
  language?: string
  value: string
  closed?: boolean
}

export interface ICodeBlockProps {
  block: IMdCodeBlock
  onCopy?: ((value: string) => void | Promise<void>) | undefined
}

const TokenRun = ({ tokens }: { tokens: CodeTokenLines[number] }) => (
  <>
    {tokens.map((token, index) => (
      <Text
        key={index}
        size={ETextRole.Xs}
        family={EFontFamily.Mono}
        leading={RELAXED_LEADING}
        color={token.color ?? undefined}
        selectable
      >
        {token.text}
      </Text>
    ))}
  </>
)

const TokenLines = ({ tokens }: { tokens: CodeTokenLines }) => (
  <>
    {tokens.map((line, index) => (
      <Fragment key={index}>
        <TokenRun tokens={line} />
        {index < tokens.length - 1 ? '\n' : null}
      </Fragment>
    ))}
  </>
)

const useHighlight = ({
  code,
  language,
  dark,
  highlightable,
}: {
  code: string
  language: string | undefined
  dark: boolean
  highlightable: boolean
}): CodeTokenLines | null => {
  const key = highlightable ? highlightKeyOf({ code, language, dark }) : null
  const [result, setResult] = useState<IHighlightResult | null>(null)

  useEffect(() => {
    if (key === null) {
      return
    }
    let active = true
    void cachedHighlightsOf({ code, language, dark }).then((tokens) => {
      if (active) {
        setResult({ key, tokens })
      }
    })
    return () => {
      active = false
    }
  }, [key, code, language, dark])

  return tokensForRequest({ result, key })
}

const useCopied = ({
  value,
  onCopy,
}: {
  value: string
  onCopy: ((value: string) => void | Promise<void>) | undefined
}): { copied: boolean; handleCopy: () => void } => {
  const [copied, setCopied] = useState(false)
  const [feedback] = useState(() => createCopyFeedback({ onChange: setCopied }))

  feedback.setSource(value)

  useEffect(() => {
    feedback.activate()
    return () => feedback.dispose()
  }, [feedback])

  const handleCopy = () => {
    if (onCopy === undefined) {
      return
    }
    feedback.copy({ value, write: onCopy })
  }

  return { copied, handleCopy }
}

export const CodeBlock = ({ block, onCopy }: ICodeBlockProps) => {
  const theme = useTheme()
  const dark = useIsDark()
  const { value, language, closed = true } = block
  const highlightable = shouldHighlight({ closed, value })
  const tokens = useHighlight({ code: value, language, dark, highlightable })
  const { copied, handleCopy } = useCopied({ value, onCopy })
  const label = language === undefined || language.length === 0 ? 'text' : language

  return (
    <View
      style={[
        styles.code,
        {
          borderColor: theme.input,
          backgroundColor: dark ? withAlpha({ color: theme.input, alpha: 0.3 }) : 'transparent',
        },
      ]}
    >
      <View style={styles.codeHeader}>
        <Text size={ETextRole.Xs} family={EFontFamily.Mono} tone={ETextTone.Muted}>
          {label}
        </Text>
        {onCopy === undefined ? null : (
          <Button
            label={copyLabelOf({ copied })}
            variant={EButtonVariant.Ghost}
            size={EButtonSize.IconSm}
            icon={copied ? Check : Copy}
            onPress={handleCopy}
          />
        )}
      </View>
      <ScrollView scrollsToTop={false} horizontal showsHorizontalScrollIndicator={false}>
        <Text
          size={ETextRole.Xs}
          family={EFontFamily.Mono}
          leading={RELAXED_LEADING}
          selectable
          style={styles.codeBody}
        >
          {tokens === null ? value : <TokenLines tokens={tokens} />}
        </Text>
      </ScrollView>
    </View>
  )
}
