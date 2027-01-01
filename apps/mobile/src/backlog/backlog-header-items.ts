import type { NativeStackHeaderItem } from 'expo-router'

import type { IBacklogFilterChoice } from './backlog-filter'

export const ADD_BACKLOG_ITEM_LABEL = 'Add backlog item'
export const BACKLOG_OPTIONS_LABEL = 'Backlog options'
export const REORDER_BACKLOG_LABEL = 'Reorder open items'

type TMenuItem = Extract<NativeStackHeaderItem, { type: 'menu' }>['menu']['items'][number]

export const backlogHeaderItemsOf = ({
  choices,
  choice,
  onChoose,
  onReorder,
  onAdd,
}: {
  choices: readonly IBacklogFilterChoice[]
  choice: string
  onChoose: (value: string) => void
  onReorder?: (() => void) | undefined
  onAdd: () => void
}): NativeStackHeaderItem[] => {
  const filter: TMenuItem[] =
    choices.length === 0
      ? []
      : [
          {
            type: 'submenu',
            label: 'Show',
            inline: true,
            items: choices.map(({ value, label }) => ({
              type: 'action',
              label,
              state: value === choice ? 'on' : 'off',
              onPress: () => onChoose(value),
            })),
          },
        ]
  const reorder: TMenuItem[] =
    onReorder === undefined
      ? []
      : [
          {
            type: 'action',
            label: REORDER_BACKLOG_LABEL,
            icon: { type: 'sfSymbol', name: 'arrow.up.arrow.down' },
            onPress: onReorder,
          },
        ]
  const items = [...filter, ...reorder]
  const add: NativeStackHeaderItem = {
    type: 'button',
    label: ADD_BACKLOG_ITEM_LABEL,
    accessibilityLabel: ADD_BACKLOG_ITEM_LABEL,
    icon: { type: 'sfSymbol', name: 'plus' },
    onPress: onAdd,
  }
  if (items.length === 0) return [add]
  return [
    add,
    {
      type: 'menu',
      label: BACKLOG_OPTIONS_LABEL,
      accessibilityLabel: BACKLOG_OPTIONS_LABEL,
      icon: { type: 'sfSymbol', name: 'line.3.horizontal.decrease' },
      menu: { items },
    },
  ]
}
