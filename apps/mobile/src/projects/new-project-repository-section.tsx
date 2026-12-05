import { CardRow, ETextTone, Spinner, useTheme } from '@dltech/atlas-ui-native'
import type { ReactNode } from 'react'

import { useAuth } from '../auth/auth-provider'
import { EResourceState } from '../settings/api-resource-state'
import { EGithubFlow, useGithubConnect } from '../settings/github/use-github-connect'
import { NoteRow } from '../settings/note-row'
import { ActionRow, NavRow, Section } from '../settings/settings-parts'
import { useNewProject } from './new-project-provider'

const NOT_CONNECTED_NOTE =
  "GitHub isn't connected. Connect it to list your repositories, or paste a GitHub URL."

const GithubConnectRows = ({ locked }: { locked: boolean }) => {
  const theme = useTheme()
  const { api } = useAuth()
  const { github } = useNewProject()
  const { flow, connect } = useGithubConnect({ api, onChanged: github.reload })
  const busy = flow.status === EGithubFlow.Starting || flow.status === EGithubFlow.Waiting
  const handleConnect = () => {
    if (!locked) connect()
  }
  if (github.state === EResourceState.Loading) {
    return (
      <CardRow>
        <Spinner color={theme.primary} size={16} />
      </CardRow>
    )
  }
  if (github.state === EResourceState.Failed) {
    return (
      <>
        <NoteRow text="GitHub repositories could not be loaded." tone={ETextTone.Destructive} />
        <ActionRow label="Try again" onPress={github.reload} />
      </>
    )
  }
  if (github.repos !== null) return null
  return (
    <>
      <NoteRow text={NOT_CONNECTED_NOTE} />
      <ActionRow label="Connect GitHub" loading={busy} onPress={handleConnect} />
      {flow.status === EGithubFlow.Failed ? (
        <NoteRow text={flow.message} tone={ETextTone.Destructive} />
      ) : null}
    </>
  )
}

export const NewProjectRepositorySection = ({
  locked,
  onPickRepository,
  children,
}: {
  locked: boolean
  onPickRepository: () => void
  children: ReactNode
}) => {
  const { draft } = useNewProject()
  const description =
    draft.repo === null
      ? 'Threads in this project clone it.'
      : 'Threads in this project clone it. They start from this branch unless you pick another.'
  return (
    <Section title="Repository" description={description}>
      <NavRow label="Repository" value={draft.repo ?? 'Choose'} onPress={onPickRepository} />
      {children}
      <GithubConnectRows locked={locked} />
    </Section>
  )
}
