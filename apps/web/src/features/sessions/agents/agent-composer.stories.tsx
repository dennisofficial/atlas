import { useState } from 'react'

import { Context, EContextRingTone } from '@dltech/atlas-ui/ai/context'
import { EEffort, ModelSelector } from '@dltech/atlas-ui/ai/model-selector'
import { MODELS } from '@dltech/atlas-ui/fixtures/agent'

import { ThreadComposer } from '@/features/threads/thread-composer'

import { AgentPanelHeader } from './agent-panel-header'

const meta = {
  title: 'Sessions/Sub-agent pane',
  parameters: { layout: 'fullscreen' },
}

export default meta

const IDENTITY = {
  agentType: 'builder',
  intent: 'Mobile sub-agent model and context bar',
  status: 'running',
  working: true,
  alive: true,
  failure: undefined,
}

const BACK = { text: 'Session', aria: 'Back to session' }

const handleClose = () => undefined

const Pane = ({ width, draft: initial = '' }: { width: number; draft?: string }) => {
  const [model, setModel] = useState('claude-opus')
  const [effort, setEffort] = useState(EEffort.Medium)
  const [draft, setDraft] = useState(initial)
  const [working, setWorking] = useState(true)
  const identity = { ...IDENTITY, working, alive: working, status: working ? 'running' : 'stopped' }
  return (
    <div className="flex h-svh flex-col bg-card" style={{ width }}>
      <AgentPanelHeader
        agentId="agent-7"
        identity={identity}
        backLabel={BACK}
        resume={null}
        onClose={handleClose}
      />
      <p className="min-h-0 flex-1 px-6 py-6 text-sm text-muted-foreground">
        Reading the composer before I add the bar.
      </p>
      <div className="shrink-0 px-4 pb-4">
        <ThreadComposer
          value={draft}
          onValueChange={setDraft}
          onSubmit={() => setDraft('')}
          sending={false}
          working={working}
          onStop={() => setWorking(false)}
          placeholder="Message this sub-agent…"
        >
          <ModelSelector
            models={MODELS}
            value={model}
            onValueChange={setModel}
            effort={effort}
            onEffortChange={setEffort}
          />
          <span aria-hidden className="flex-1" />
          <Context used={412_000} limit={1_000_000} tone={EContextRingTone.Danger} />
        </ThreadComposer>
      </div>
    </div>
  )
}

export const Desktop = { render: () => <Pane width={640} /> }

export const Narrow = { render: () => <Pane width={360} /> }

export const Steering = {
  render: () => <Pane width={640} draft="Skip the log and run the stage spec." />,
}
