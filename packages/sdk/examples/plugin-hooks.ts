import { anthropic } from '@ai-sdk/anthropic'
import {
  EStage,
  EToolEffect,
  PromptFragment,
  SchemaTool,
  TAKES_NO_PATHS,
  createAgent,
  defineSdkPlugin,
  webPlugin,
  type PromptContext,
  type ToolOutcome,
  type ToolRun,
} from '@byatlas/agent-sdk'
import { z } from 'zod'

const noteSchema = z.object({ text: z.string() }).strict()

const noteBody = z.object({ type: z.literal('note.saved'), text: z.string() })

class SaveNoteTool extends SchemaTool<typeof noteSchema> {
  readonly name = 'save_note'
  readonly description = 'Save a note to the thread.'
  readonly effect = EToolEffect.Write
  readonly inputSchema = noteSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(args: ToolRun<typeof noteSchema>): Promise<ToolOutcome> {
    return { ok: true, output: null, modelText: `saved: ${args.input.text}` }
  }
}

class NotesPrompt extends PromptFragment {
  readonly id = 'notes'

  text(_ctx: PromptContext): string {
    return 'When the operator asks to save a note, call save_note with the note text.'
  }
}

const notesPlugin = defineSdkPlugin({
  name: 'notes',
  events: [noteBody],
  tools: () => [new SaveNoteTool()],
  prompts: [new NotesPrompt()],
  hooks: () => ({
    beforeTurn: [
      {
        name: 'notes.rules',
        order: { stage: EStage.Guard, nudge: 0 },
        run: async () => ({ additionalContext: 'A note is one line of plain text.' }),
      },
      {
        name: 'notes.greeting',
        order: { stage: EStage.Observe, nudge: 0 },
        run: async () => ({
          additionalContext: 'Greet the operator before saving the first note.',
        }),
      },
    ],
    afterTurn: [
      {
        name: 'notes.remember',
        order: { stage: EStage.Observe, nudge: 0 },
        run: async () => ({
          drafts: [
            { type: 'context-loaded', slot: 'notes', key: 'notes.turn', content: 'turn over' },
          ],
        }),
      },
    ],
  }),
})

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  plugins: [notesPlugin, webPlugin({ jinaKey: () => process.env.JINA_API_KEY })],
  overrides: {
    onChunk: (chunk) => (chunk.type === 'reasoning-delta' ? null : chunk),
  },
})

const result = await agent.send('Save a note that says buy milk.')
console.log(result.status)

for (const event of await agent.history()) {
  if (event.type === 'context-loaded') console.log(`loaded by ${event.slot}`)
}
