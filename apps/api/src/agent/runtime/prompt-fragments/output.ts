import { CODING_GUIDANCE, PromptFragment } from '@dltech/atlas-core'

export class OutputShapeFragment extends PromptFragment {
  readonly id = 'output.shape'

  text(): string {
    return [
      'Choose the clearest format. Atlas renders Markdown, tables and fenced code.',
      'Use a ```mermaid fence for diagrams and charts. Write math as $$…$$. A single $ denotes a price.',
      'An image written as ![alt](path) renders where you write it, so an image inside a sentence breaks that line. Put each image on its own line.',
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
