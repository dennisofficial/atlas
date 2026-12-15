import type { MessageRehypePlugin } from '@dltech/atlas-ui/ai/message-response'

import { rehypeSpeechSentences } from './rehype-speech-sentences'

const WITH_SPEECH: { rehypePlugins: MessageRehypePlugin[] } = {
  rehypePlugins: [rehypeSpeechSentences()],
}

const WITHOUT_SPEECH: Record<string, never> = {}

export function speechPluginsOf(args: {
  streaming: boolean
}): typeof WITH_SPEECH | typeof WITHOUT_SPEECH {
  return args.streaming ? WITHOUT_SPEECH : WITH_SPEECH
}
