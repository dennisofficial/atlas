import { isUnsupportedFactoryError } from '@dltech/atlas-client/factory'
import { CardList, ETextRole, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Stack } from 'expo-router'
import { useCallback } from 'react'
import { StyleSheet, View } from 'react-native'

import { TabScroll } from '../../layout/tab-scroll'
import { useContentWidth } from '../../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../../navigation/header-options'
import { useRoutinesVersion } from '../../routines/routine-changes'
import { EResourceState } from '../../settings/api-resource-state'
import { useApiResource } from '../../settings/use-api-resource'
import { EFactoryPage } from '../factory-page-state'
import { FactoryPageStatus } from '../factory-page-status'
import { useFactoryClient } from '../use-factory-client'

type TPrompt = { supported: true; prompt: string } | { supported: false }

export const FactoryPromptScreen = ({ routineId }: { routineId: string }) => {
  const barWidth = useContentWidth()
  const client = useFactoryClient()
  const version = useRoutinesVersion()
  const load = useCallback(async (): Promise<TPrompt | null> => {
    if (client === null) return null
    try {
      return { supported: true, prompt: await client.runPrompt({ routineId }) }
    } catch (error) {
      if (isUnsupportedFactoryError(error)) return { supported: false }
      throw error
    }
  }, [client, routineId])
  const held = useApiResource({ load, deps: [load, version] })

  const renderBody = () => {
    if (held.data?.supported === true) {
      return (
        <CardList>
          <View style={styles.box}>
            <Text size={ETextRole.Sm} selectable style={styles.prompt}>
              {held.data.prompt}
            </Text>
          </View>
        </CardList>
      )
    }
    if (held.data !== null) {
      return <FactoryPageStatus page={EFactoryPage.Unsupported} onRetry={held.reload} />
    }
    const page = held.state === EResourceState.Failed ? EFactoryPage.Failed : EFactoryPage.Loading
    return <FactoryPageStatus page={page} onRetry={held.reload} />
  }

  return (
    <TabScroll>
      <Stack.Screen options={pushedHeaderOptionsOf({ title: 'What the job is told', barWidth })} />
      {renderBody()}
    </TabScroll>
  )
}

const styles = StyleSheet.create({
  box: {
    paddingHorizontal: space(4),
    paddingVertical: space(3),
  },
  prompt: {
    lineHeight: 20,
  },
})
