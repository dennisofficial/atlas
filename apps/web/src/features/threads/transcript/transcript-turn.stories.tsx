import { ETranscriptKind, type ReportItem } from '../data/transcript-items'
import { ETurnKind, type Turn } from '../data/transcript-turns'
import { TurnView, type TranscriptActions } from './transcript-turn'

const meta = {
  title: 'Threads/Transcript report turns',
  parameters: { layout: 'fullscreen' },
}

export default meta

const ACTIONS: TranscriptActions = {
  rewind: null,
  summarise: null,
  resume: null,
  openChanges: null,
  openAgent: () => undefined,
  openPodSize: null,
  podStart: { phase: undefined, sandboxReason: undefined, agent37Status: undefined },
  retryWake: null,
}

const explore: ReportItem = {
  kind: ETranscriptKind.Report,
  id: 'evt_8',
  agentId: 'thr_explore',
  agentType: 'explore',
  intent: 'vault audit',
  elapsed: '2m 10s',
  failed: false,
  report:
    'The vault opens every path in `src/vault.ts:41`.\n\n- the audit log is empty\n- no keys rotate',
}

const builder: ReportItem = {
  kind: ETranscriptKind.Report,
  id: 'evt_9',
  agentId: 'thr_builder',
  agentType: 'builder',
  intent: 'rotate the vault keys',
  elapsed: '6m 02s',
  failed: false,
  report: 'Rotation lands in `src/vault/rotate.ts:18` and the tests cover the empty ledger.',
}

const teammate: ReportItem = {
  ...builder,
  id: 'evt_10',
  agentId: 'thr_teammate',
  agentType: 'teammate',
  intent: 'Rewrite: foundation contracts',
  report: 'The foundation contracts are rewritten and the branches are rebased.',
}

const turnOf = (item: ReportItem): Turn => ({ kind: ETurnKind.Report, id: item.id, item })

const rows = [explore, builder, teammate].map((item) => (
  <div key={item.id} className="border-b px-4 py-3">
    <TurnView turn={turnOf(item)} now={0} userName={undefined} actions={ACTIONS} />
  </div>
))

export const ReportRouting = {
  render: () => <div className="max-w-3xl">{rows}</div>,
}
