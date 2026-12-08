import { EClassifierMode } from '../policy/classifier/triage'
import { EWebSearchBackend } from '../web/search'
import { EImageModelWire } from './cloud/setting-enums'
import { ESettingPage, type SettingDefinition } from './definition'
import { ESettingId } from './setting-id'
import { ESettingKind } from './value'

export const TOOL_ROWS: readonly SettingDefinition[] = [
  {
    id: ESettingId.ClassifierMode,
    page: ESettingPage.General,
    group: 'Nudges',
    label: 'Nudge before damage',
    description:
      'Whether a second, cheaper model looks at a call that trips one of the deterministic probes — an irreversible removal, a reach outside the project, a write into a worktree another agent is holding — and decides whether interrupting you is warranted. Shadow watches and records without ever pausing anything, which is how the pause rate gets measured before it is trusted; nudge lets it ask.',
    kind: ESettingKind.Choice,
    fallback: EClassifierMode.Shadow,
    options: [
      {
        value: EClassifierMode.Off,
        label: 'off',
        detail: 'no classification',
        note: 'Nothing is derived and nothing is recorded. The call goes to the tool exactly as it would have without this feature.',
      },
      {
        value: EClassifierMode.Shadow,
        label: 'shadow',
        detail: 'watches only',
        note: 'The whole pipeline runs and writes a row saying what it would have done, and every call still runs. This is where the rate of would-be interruptions becomes a number rather than a fear.',
      },
      {
        value: EClassifierMode.Nudge,
        label: 'nudge',
        detail: 'may ask',
        note: 'The same pipeline, except that a call the judge says it cannot let pass unseen stops and asks you. Only a model that can name what would be lost is allowed to interrupt.',
      },
    ],
  },
  {
    id: ESettingId.WebSearchBackend,
    page: ESettingPage.General,
    group: 'Web',
    label: 'Search backend',
    description:
      'Which search service web_search asks. Every one of them is somebody else\u2019s, so Atlas picks none for you: Bing answers with no account at all and is the fallback, and the rest are better in exchange for a key you get yourself. The ones that return the text of each page rather than a one-line snippet are worth the setup, because a result carrying its own text saves the model a fetch per link.',
    kind: ESettingKind.Choice,
    fallback: EWebSearchBackend.Bing,
    options: [
      {
        value: EWebSearchBackend.Bing,
        label: 'Bing',
        detail: 'no key',
        note: 'Nothing to set up, and nothing to sign up for. Returns a title and a snippet per result, so reading anything means a web_fetch after it. It throttles a burst of queries from one address, so a long research turn may meet a challenge page.',
      },
      {
        value: EWebSearchBackend.DuckDuckGo,
        label: 'DuckDuckGo',
        detail: 'no key',
        note: 'Nothing to set up either, but it now answers an automated search with a throttle more often than with results, which is why it is no longer the fallback. Kept for the case where its own address does answer.',
      },
      {
        value: EWebSearchBackend.Jina,
        label: 'Jina',
        detail: 'key needed',
        note: 'Returns the extracted text of each page, not just a snippet. Its free key allows 500 searches a minute; an anonymous search is refused now, so the key is not optional.',
      },
      {
        value: EWebSearchBackend.Tavily,
        label: 'Tavily',
        detail: 'key needed',
        note: 'Built for agents rather than for people: results come back with the full page text already extracted. A thousand searches a month are free and no card is asked for.',
      },
      {
        value: EWebSearchBackend.Exa,
        label: 'Exa',
        detail: 'key needed',
        note: 'Embedding-based search that reads queries written as sentences rather than as keywords, and returns page text with each result. Generous free tier, no card.',
      },
      {
        value: EWebSearchBackend.Brave,
        label: 'Brave',
        detail: 'key needed',
        note: 'An index of its own rather than a wrapper over somebody else\u2019s, with clean, fast results. Every key starts with $5 of free calls a month, about a thousand searches, and results also carry the page text for the top hits, which saves the fetch that a snippet-only backend costs.',
      },
      {
        value: EWebSearchBackend.SearXNG,
        label: 'SearXNG',
        detail: 'instance url',
        note: 'Your own metasearch instance, so the queries leave no account behind. Set the row below to its address. Public instances almost always disable the JSON output this needs, so in practice this means one you run.',
      },
    ],
  },
  {
    id: ESettingId.WebSearchKey,
    page: ESettingPage.General,
    group: 'Web',
    label: 'Search key',
    description:
      'What the selected backend needs before it will answer \u2014 a key for most of them, an address for a SearXNG instance of your own. It belongs to whichever backend is chosen above, so switching backend shows the one that backend needs. Atlas never reads it from the environment and never writes it to a setting: it is sealed in the secrets file beside the account vault, and only the last four characters are ever shown again.',
    kind: ESettingKind.Secret,
    fallback: '',
    masked: true,
  },
  {
    id: ESettingId.ImageModel,
    page: ESettingPage.General,
    group: 'Images',
    label: 'Image model',
    description:
      'The model image_generate uses when the agent names none. Only models that support Zero Data Retention are listed, because the gateway refuses the rest. Nano Banana 2 is fast and cheap, Nano Banana Pro draws the most detail, MAI Image 2.7 answers at full source resolution, and Grok Imagine 2.0 has a different look. Any model can still be named in a single call, and the agent does that to compare them.',
    kind: ESettingKind.Choice,
    fallback: EImageModelWire.Gemini31FlashImage,
    options: [
      {
        value: EImageModelWire.Gemini31FlashImage,
        label: 'Nano Banana 2',
        detail: 'fast',
        note: 'Google\u2019s fast image model, and the fallback: a picture in about ten seconds at a modest resolution, cheap enough to run a few times while comparing prompts.',
      },
      {
        value: EImageModelWire.Gemini3ProImage,
        label: 'Nano Banana Pro',
        detail: 'detailed',
        note: 'The same family with more of the prompt followed and more detail in the result. Slower, and each picture costs several times what the fast model does.',
      },
      {
        value: EImageModelWire.MaiImage27,
        label: 'MAI Image 2.7',
        note: 'Microsoft\u2019s image model, which answers at the full resolution of the source image, so an edit keeps the size of the picture it started from.',
      },
      {
        value: EImageModelWire.MaiImage27Flash,
        label: 'MAI Image 2.7 Flash',
        detail: 'fast',
        note: 'The faster MAI model. Cheaper per picture and quicker to answer, with less fidelity to small details in the source.',
      },
      {
        value: EImageModelWire.GrokImagineImage20,
        label: 'Grok Imagine 2.0',
        note: 'A different stylistic family, useful when the Google and Microsoft models keep giving the same look.',
      },
    ],
  },
]
