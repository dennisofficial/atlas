import type { SessionViewOutput } from '@dltech/atlas-protocol'
import { sessionViewModelOf } from '@dltech/atlas-session-details'
import { EFontWeight, ETextRole, ETextTone, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Cpu, Folder, GitBranch, Users } from 'lucide-react-native'
import { useEffect, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAuth } from '../auth/auth-provider'
import { DetailsEmpty } from '../details/primitives/details-empty'
import { DetailsLoading } from '../details/primitives/details-loading'
import { DetailsRow } from '../details/primitives/details-row'
import { DetailsSection } from '../details/primitives/details-section'
import { PullRequestsSection } from '../details/sections/pull-requests-section'
import type { ISessionEntry } from './session-groups'
import { teammateRowsOf } from './session-family-model'
import { sessionInfoOf } from './session-info-model'
import { StatusIcon } from './status-icon'
import { TeammatesSection } from './teammates-section'

enum EViewState {
  Loading = 'loading',
  Ready = 'ready',
  Failed = 'failed',
}

const PullRequestsBody = ({
  state,
  sessionId,
  view,
}: {
  state: EViewState
  sessionId: string
  view: SessionViewOutput | null
}) => {
  const model = useMemo(() => sessionViewModelOf(view ?? undefined), [view])
  if (state === EViewState.Ready && model.entries.length > 0) {
    return (
      <PullRequestsSection
        sessionId={sessionId}
        entries={model.entries}
        subscriptionRows={model.subscriptionRows}
        branch={model.branch}
        detailed
      />
    )
  }
  return (
    <DetailsSection title="Pull requests">
      {state === EViewState.Loading ? <DetailsLoading text="Loading pull requests" /> : null}
      {state === EViewState.Failed ? (
        <Text size={ETextRole.Xs} tone={ETextTone.Destructive}>
          Pull requests could not be loaded.
        </Text>
      ) : null}
      {state === EViewState.Ready ? <DetailsEmpty text="No pull requests" /> : null}
    </DetailsSection>
  )
}

export const SessionInfoSheet = ({
  entry,
  parent,
  onOpenSession,
}: {
  entry: ISessionEntry
  parent: ISessionEntry | undefined
  onOpenSession: (sessionId: string) => void
}) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { api } = useAuth()
  const [state, setState] = useState<EViewState>(EViewState.Loading)
  const [view, setView] = useState<SessionViewOutput | null>(null)
  const info = sessionInfoOf({ entry, now: Date.now() })
  const teammates = useMemo(() => teammateRowsOf(entry), [entry])

  useEffect(() => {
    if (api === undefined) return undefined
    let live = true
    setState(EViewState.Loading)
    api.sessions.view.query({ sessionId: entry.id }).then(
      (output) => {
        if (!live) return
        setView(output)
        setState(EViewState.Ready)
      },
      () => {
        if (!live) return
        setState(EViewState.Failed)
      },
    )
    return () => {
      live = false
    }
  }, [api, entry.id])

  return (
    <ScrollView
      // iOS 27 scrolls this list to the top on any tap on the native bar, header buttons included.
      // ScrollToTopGuard and a UIControl overlay both failed on the iPhone Duo; only this holds.
      // Do not remove. https://github.com/react/react-native/issues/56061
      scrollsToTop={false}
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={[styles.content, { paddingBottom: space(4) + insets.bottom }]}
    >
      <View style={styles.head}>
        <Text size={ETextRole.Base} weight={EFontWeight.Semibold} numberOfLines={2}>
          {info.title}
        </Text>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {info.timeline}
        </Text>
      </View>
      <DetailsSection title="Session">
        <DetailsRow
          leading={<StatusIcon status={entry.status} unread={entry.unread} />}
          title={info.status}
          meta="Run status"
        />
        <DetailsRow icon={Cpu} title={info.model} meta="Model" />
        <DetailsRow icon={Folder} title={info.project} meta="Project" />
        <DetailsRow icon={GitBranch} title={info.branch} meta="Branch" />
        {parent === undefined ? null : (
          <DetailsRow
            icon={Users}
            title={parent.title}
            meta="Teammate of"
            drillIn
            onPress={() => onOpenSession(parent.id)}
          />
        )}
      </DetailsSection>
      <PullRequestsBody state={state} sessionId={entry.id} view={view} />
      <TeammatesSection rows={teammates} onOpenSession={onOpenSession} />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: {
    gap: space(5),
    paddingHorizontal: space(4),
    paddingTop: space(2),
  },
  head: {
    gap: space(1),
  },
})
