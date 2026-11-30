import {
  mcpDraftIsValid,
  mcpServerPutInputOf,
  serverIdOf,
  type McpServerDraft,
} from '@dltech/atlas-client/settings'
import { EMcpTransportKind } from '@dltech/atlas-wire/web'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { useAuth } from '../../../auth/auth-provider'
import { ChoiceRow } from '../../../settings/choice-row'
import { mcpScopeOfParams, type McpAddParams } from '../../../settings/mcp/mcp-add-scope'
import { FieldRow } from '../../../settings/field-row'
import { FormMessage } from '../../../settings/form-message'
import { HeaderAction } from '../../../settings/header-action'
import { Section } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'
import { SwitchRow } from '../../../settings/switch-row'

const TRANSPORTS = [
  { value: EMcpTransportKind.Stdio, label: 'Command (stdio)' },
  { value: EMcpTransportKind.Http, label: 'Remote (HTTP)' },
]

export default function AddMcpServerScreen() {
  const { api } = useAuth()
  const params = useLocalSearchParams<McpAddParams>()
  const scope = mcpScopeOfParams(params)
  const [name, setName] = useState('')
  const [kind, setKind] = useState(EMcpTransportKind.Stdio)
  const [target, setTarget] = useState('')
  const [extra, setExtra] = useState('')
  const [proxy, setProxy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string>()
  const isStdio = kind === EMcpTransportKind.Stdio
  const personal = scope.kind === 'user'
  const draft: McpServerDraft = {
    id: personal ? serverIdOf(name) : name.trim(),
    kind,
    target,
    extra,
    proxy,
  }
  const valid = mcpDraftIsValid(draft)
  const placeholder =
    kind === EMcpTransportKind.Http ? 'https://example.com/mcp' : 'bunx tool@latest'
  const extraHint = isStdio
    ? 'One KEY=value per line. $NAME reads a secret.'
    : 'One Header: value per line. $NAME reads a secret.'

  const handleSave = () => {
    if (!valid || api === undefined || saving) return
    setSaving(true)
    setFailure(undefined)
    api.mcpServers.put
      .mutate(mcpServerPutInputOf({ scope, draft }))
      .then(() => router.back())
      .catch(() => setFailure('The server could not be saved.'))
      .finally(() => setSaving(false))
  }

  return (
    <SettingsScroll>
      <HeaderAction
        label="Add"
        accessibilityLabel="Add MCP server"
        symbol="checkmark"
        disabled={!valid || saving}
        onPress={handleSave}
      />
      <Section title={personal ? 'Server' : 'Override or add'}>
        <FieldRow
          label={personal ? 'Name' : 'ID'}
          value={name}
          onChangeText={setName}
          placeholder={personal ? 'filesystem' : 'playwright'}
          autoCapitalize="none"
          hint={
            personal && name.length > 0 ? `Saved as ${serverIdOf(name) || 'none yet'}` : undefined
          }
        />
        <ChoiceRow
          label="Transport"
          value={kind}
          options={TRANSPORTS}
          onChange={(next) => setKind(next)}
        />
        <FieldRow
          label={isStdio ? 'Command' : 'URL'}
          value={target}
          onChangeText={setTarget}
          placeholder={placeholder}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <FieldRow
          label={isStdio ? 'Environment' : 'Headers'}
          value={extra}
          onChangeText={setExtra}
          placeholder={isStdio ? 'API_KEY=...' : 'Authorization: Bearer ...'}
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          hint={extraHint}
        />
      </Section>
      <Section>
        <SwitchRow
          label="Run on my Mac"
          detail="The Mac app starts this server on your Mac instead of in the sandbox."
          value={proxy}
          onValueChange={setProxy}
        />
      </Section>
      {failure === undefined ? null : <FormMessage error text={failure} />}
    </SettingsScroll>
  )
}
