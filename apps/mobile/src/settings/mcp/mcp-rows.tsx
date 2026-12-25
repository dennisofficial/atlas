import {
  Button,
  CardRow,
  EButtonSize,
  EButtonVariant,
  EFontFamily,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Switch,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { mcpServerTitleOf } from '@dltech/atlas-core'
import { space } from '@dltech/atlas-ui/tokens'
import { EMcpAuthState, type McpRow } from '@dltech/atlas-client/settings'
import { EMcpTransportKind, type McpOauthServer } from '@dltech/atlas-wire/web'
import { Ellipsis } from 'lucide-react-native'
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native'

import { McpServerMark } from '../../thread/components/mcp-server-mark'
import { signInTargetOf } from './sign-in-target'
import type { McpControls } from './use-mcp'

export const confirmRemove = (args: { name: string; onRemove: () => void }) => {
  const text = `Remove ${args.name}? Threads stop using it.`
  if (Platform.OS === 'web') {
    if (window.confirm(text)) args.onRemove()
    return
  }
  Alert.alert('Remove MCP server', text, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: args.onRemove },
  ])
}

const SignInControl = ({
  mcp,
  server,
}: {
  mcp: McpControls
  server: McpOauthServer | undefined
}) => {
  const target = signInTargetOf(server)
  if (target === undefined) return null
  const state = mcp.authStateOf(server)
  if (state === EMcpAuthState.SignedIn) {
    return (
      <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
        Signed in
      </Text>
    )
  }
  return (
    <Button
      label={state === EMcpAuthState.SignInAgain ? 'Sign in again' : 'Sign in'}
      variant={
        state === EMcpAuthState.SignInAgain ? EButtonVariant.Secondary : EButtonVariant.Outline
      }
      size={EButtonSize.Sm}
      loading={mcp.busyId === target.serverId}
      onPress={() => mcp.signIn(target)}
    />
  )
}

type ServerRowProps = { mcp: McpControls; row: McpRow; onMove: () => void }

const ServerActions = ({ mcp, row, onMove }: ServerRowProps) => {
  const theme = useTheme()
  const cloudServer = mcp.cloudServerOf(row.id)
  const signedIn =
    cloudServer !== undefined && mcp.authStateOf(cloudServer) === EMcpAuthState.SignedIn
  const handlePress = () => {
    if (Platform.OS === 'web') {
      confirmRemove({
        name: row.id,
        onRemove: () => void mcp.remove(row.id).catch(() => undefined),
      })
      return
    }
    Alert.alert(mcpServerTitleOf(row.id), row.target, [
      ...(signedIn
        ? [
            {
              text: 'Sign out',
              onPress: () => void mcp.signOut(cloudServer.id).catch(() => undefined),
            },
          ]
        : []),
      { text: 'Move to…', onPress: onMove },
      {
        text: 'Remove',
        style: 'destructive' as const,
        onPress: () => confirmRemove({ name: row.id, onRemove: () => void mcp.remove(row.id) }),
      },
      { text: 'Cancel', style: 'cancel' as const },
    ])
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Actions for ${mcpServerTitleOf(row.id)}`}
      hitSlop={8}
      onPress={handlePress}
    >
      <Icon icon={Ellipsis} color={theme.mutedForeground} size={18} />
    </Pressable>
  )
}

export const ServerRow = ({ mcp, row, onMove }: ServerRowProps) => (
  <CardRow>
    <View style={styles.copy}>
      <View style={styles.head}>
        <McpServerMark server={row.id} icon={row.icon} />
        <Text size={ETextRole.Sm} weight={EFontWeight.Medium}>
          {mcpServerTitleOf(row.id)}
        </Text>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {row.kind === EMcpTransportKind.Http ? 'http' : 'stdio'}
        </Text>
        {row.proxy === true ? (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
            Mac
          </Text>
        ) : null}
      </View>
      <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1} family={EFontFamily.Mono}>
        {row.target}
      </Text>
      <View style={styles.oauth}>
        <SignInControl mcp={mcp} server={row.enabled ? mcp.cloudServerOf(row.id) : undefined} />
      </View>
    </View>
    <View style={styles.trailing}>
      <Switch
        accessibilityLabel={`Enable ${row.id}`}
        value={row.enabled}
        onValueChange={(enabled) => void mcp.toggle({ id: row.id, enabled }).catch(() => undefined)}
      />
      <ServerActions mcp={mcp} row={row} onMove={onMove} />
    </View>
  </CardRow>
)

const styles = StyleSheet.create({
  copy: {
    flexGrow: 1,
    flexShrink: 1,
    gap: space(1),
  },
  head: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(2),
  },
  oauth: {
    alignItems: 'flex-start',
    flexDirection: 'row',
  },
  trailing: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
})
