import { CODING_GUIDANCE, PromptFragment } from '@dltech/atlas-core'

export class OutputShapeFragment extends PromptFragment {
  readonly id = 'output.shape'

  text(): string {
    return [
      'Choose the clearest format. Atlas renders Markdown, tables and fenced code.',
      'Use a ```mermaid fence for diagrams and charts. Write math as $$…$$. A single $ denotes a price.',
      'For 1 to 3 numbers tracked over time, never as decoration, use a ```kpi fence of JSON [{label, unit, better: "lower"|"higher", target?, points: [{at: ISO date, value}]}], oldest first.',
      'The operator does not see an image or a video you read or generate: it stays inside the collapsed tool call. To show one, write ![alt](path) in your reply. A video plays in place; use an H.264 .mp4 of at most 100 MB, which every client can play. Earlier messages fold away when the turn ends, so put an image the operator must see in your final message.',
      'An image renders where you write it, so an image inside a sentence breaks that line. Put each image on its own line.',
      'To compare images or variants, put them side by side in a table with one column for each.',
    ].join(' ')
  }
}

export class CiteFileAndLineFragment extends PromptFragment {
  readonly id = 'output.cite-file-and-line'

  text(): string {
    return CODING_GUIDANCE.cite
  }
}
