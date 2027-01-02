import {
  EColorScheme,
  EFontFamily,
  EFontWeight,
  ETextRole,
  semantic,
} from '@dltech/atlas-ui/tokens'
import { createElement, type ReactNode, useEffect } from 'react'

type LayoutEvent = { nativeEvent: { layout: { width: number; height: number } } }

export const shared: { url: string }[] = []
export const alerts: { title: string; message: string | undefined }[] = []
export const downloads: { url: string; uri: string }[] = []
export const written: { uri: string; bytes: Uint8Array }[] = []
export const downloadFailures: Error[] = []

export const resetNativeRecords = () => {
  for (const records of [shared, alerts, downloads, written, downloadFailures]) records.length = 0
}

export const expoFileSystemMock = () => {
  class Directory {
    uri: string
    constructor(parent: string | { uri: string }, name?: string) {
      const base = typeof parent === 'string' ? parent : parent.uri
      this.uri = name === undefined ? base : `${base}/${name}`
    }
    create() {}
  }
  class File extends Directory {
    write(bytes: Uint8Array) {
      written.push({ uri: this.uri, bytes })
    }
    static async downloadFileAsync(url: string, target: File) {
      const failure = downloadFailures.shift()
      if (failure !== undefined) throw failure
      downloads.push({ url, uri: target.uri })
      return target
    }
  }
  return { Directory, File, Paths: { cache: new Directory('file:///cache') } }
}

export const expoRouterMock = () => ({
  router: {
    push: () => undefined,
    back: () => undefined,
    replace: (_href: unknown) => undefined,
    dismissTo: (_href: unknown) => undefined,
  },
  Stack: { Screen: () => null },
  useFocusEffect: (_effect: () => void) => undefined,
  usePathname: () => '/',
})

export const reactNativeMock = () => ({
  Platform: {
    OS: 'ios',
    select: <T>(choices: { ios?: T; default?: T }) => choices.ios ?? choices.default,
  },
  Alert: {
    alert: (title: string, message?: string) => void alerts.push({ title, message }),
  },
  Share: {
    share: async (content: { url: string }) => {
      shared.push(content)
      return { action: 'dismissedAction' }
    },
  },
  Linking: { openURL: async () => undefined },
  Text: ({ children }: { children?: ReactNode }) => createElement('span', null, children),
  ScrollView: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  useWindowDimensions: () => ({ width: 440, height: 956 }),
  AppState: {
    addEventListener: () => ({ remove: () => undefined }),
    currentState: 'active',
  },
  Pressable: ({
    accessibilityLabel,
    disabled,
    onPress,
    children,
  }: {
    accessibilityLabel?: string
    disabled?: boolean
    onPress?: () => void
    children?: ReactNode
  }) =>
    createElement(
      'button',
      { 'aria-label': accessibilityLabel, disabled, onClick: onPress, type: 'button' },
      children,
    ),
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
  View: ({
    children,
    onLayout,
  }: {
    children?: ReactNode
    onLayout?: (event: LayoutEvent) => void
  }) => {
    useEffect(() => {
      onLayout?.({ nativeEvent: { layout: { width: 300, height: 300 } } })
    }, [onLayout])
    return createElement('div', null, children)
  },
})

export const uiNativeMock = () => ({
  EFontFamily,
  EFontWeight,
  ETextRole,
  ETextTone: { Muted: 'muted', Destructive: 'destructive' },
  EButtonSize: { Default: 'default', Lg: 'lg' },
  EButtonVariant: { Default: 'default', Outline: 'outline', Ghost: 'ghost' },
  Button: () => null,
  Card: () => null,
  CardList: () => null,
  CardRow: () => null,
  Switch: () => null,
  Input: () => null,
  CodeBlock: () => null,
  Markdown: () => null,
  Icon: () => null,
  KpiTrendLine: () => null,
  Separator: () => null,
  Spinner: () => null,
  Trace: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  TraceLine: () => null,
  ETraceStatus: { Running: 'running', Error: 'error' },
  TextSpan: ({ children }: { children?: ReactNode }) => createElement('span', null, children),
  Text: ({
    children,
    tone,
    selectable,
  }: {
    children?: ReactNode
    tone?: string
    selectable?: boolean
  }) => createElement('span', { 'data-tone': tone, 'data-selectable': selectable }, children),
  useTheme: () => semantic[EColorScheme.Dark],
  withAlpha: () => 'transparent',
})

export const lucideNativeMock = () => ({
  ArrowUpRight: () => null,
  Bot: () => null,
  CalendarClock: () => null,
  Check: () => null,
  ChevronDown: () => null,
  ChevronRight: () => null,
  ChevronUp: () => null,
  CircleAlert: () => null,
  CircleArrowUp: () => null,
  CircleCheck: () => null,
  CircleDot: () => null,
  CircleHelp: () => null,
  CirclePause: () => null,
  CircleSlash: () => null,
  ClockArrowDown: () => null,
  Clock: () => null,
  ExternalLink: () => null,
  Factory: () => null,
  FilePen: () => null,
  FileText: () => null,
  FolderGit2: () => null,
  FolderPlus: () => null,
  GitMerge: () => null,
  Globe: () => null,
  History: () => null,
  ListChecks: () => null,
  PencilLine: () => null,
  Pencil: () => null,
  Play: () => null,
  RotateCcw: () => null,
  Search: () => null,
  Sparkles: () => null,
  Terminal: () => null,
  Wrench: () => null,
  X: () => null,
})
