import type { NativeStackHeaderItem, NativeStackNavigationOptions } from 'expo-router'

import {
  leadingHeaderOptionsOf,
  pushedHeaderOptionsOf,
  TabHeaderTitle,
} from '../../navigation/header-options'
import { LAB_ITEM_LABEL_PREFIX } from './layout-geometry'

const TITLE = 'Layout lab'
const BACK_BUTTON = 1
const LEADING_ITEMS = 2
const TRAILING_ITEMS = 2
const TITLE_BUTTONS = BACK_BUTTON + LEADING_ITEMS + TRAILING_ITEMS

const SYMBOLS = {
  1: '1.circle',
  2: '2.circle',
  3: '3.circle',
  4: '4.circle',
} as const

const itemOf = (number: keyof typeof SYMBOLS): NativeStackHeaderItem => ({
  type: 'button',
  label: String(number),
  icon: { type: 'sfSymbol', name: SYMBOLS[number] },
  accessibilityLabel: `${LAB_ITEM_LABEL_PREFIX} ${number}`,
  onPress: () => undefined,
})

export const layoutLabHeaderOptionsOf = ({
  barWidth,
}: {
  barWidth: number
}): NativeStackNavigationOptions => ({
  ...pushedHeaderOptionsOf({ title: TITLE, barWidth, buttons: TITLE_BUTTONS }),
  ...leadingHeaderOptionsOf({
    leading: [itemOf(1), itemOf(2)],
    title: <TabHeaderTitle title={TITLE} />,
    glassTitle: true,
    titleButtons: TITLE_BUTTONS,
    barWidth,
  }),
  unstable_headerRightItems: () => [itemOf(3), itemOf(4)],
  headerTransparent: true,
})
