import type { Meta, StoryObj } from '@storybook/react'
import { FileTextIcon, TriangleAlertIcon } from 'lucide-react'

import { MessageImageThumb } from './message-images'
import { MessageResponse, type LocalFileProps, type LocalImageProps } from './message-response'

type Capture = { name: string; previewSrc: string; downloadHref: string }

const CHART_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240">',
  '<rect width="480" height="240" fill="#27272a"/>',
  '<rect x="48" y="30" width="2" height="180" fill="#52525b"/>',
  '<rect x="48" y="210" width="396" height="2" fill="#52525b"/>',
  '<g fill="#a1a1aa">',
  '<rect x="60" y="150" width="48" height="60"/>',
  '<rect x="132" y="112" width="48" height="98"/>',
  '<rect x="204" y="84" width="48" height="126"/>',
  '<rect x="276" y="60" width="48" height="150"/>',
  '<rect x="348" y="40" width="48" height="170"/>',
  '</g>',
  '</svg>',
].join('')

const REPORT_BODY = [
  '# CPU benchmark',
  '',
  '| run | tokens/s |',
  '| --- | --- |',
  '| warm | 148 |',
  '| cold | 52 |',
].join('\n')

const CHART_SRC = `data:image/svg+xml;utf8,${encodeURIComponent(CHART_SVG)}`
const REPORT_HREF = `data:text/markdown;charset=utf-8,${encodeURIComponent(REPORT_BODY)}`

const CAPTURES: Record<string, Capture> = {
  '/tmp/atlas-captures/cpu-benchmark.png': {
    name: 'cpu-benchmark.png',
    previewSrc: CHART_SRC,
    downloadHref: CHART_SRC,
  },
  'file:///tmp/cpu-benchmark.md': {
    name: 'cpu-benchmark.md',
    previewSrc: '',
    downloadHref: REPORT_HREF,
  },
}

const RESPONSE = [
  '## Captured references',
  '',
  'The host saved this chart from the sandbox:',
  '',
  '![CPU benchmark chart](/tmp/atlas-captures/cpu-benchmark.png)',
  '',
  'Full results are in [cpu-benchmark.md](file:///tmp/cpu-benchmark.md), and the same report also opens from a [reference-style link][report].',
  '',
  'An external link still leaves the transcript: [Atlas docs](https://docs.byatlas.dev).',
  '',
  'An unsafe scheme stays filtered: [unsafe link](javascript:alert(1)).',
  '',
  'A path the session never captured reports its state: ![Missing chart](/tmp/atlas-captures/missing.png) and [missing report](file:///tmp/atlas-captures/missing.md).',
  '',
  '[report]: file:///tmp/cpu-benchmark.md',
].join('\n')

function CapturedSourceUnavailable({ path }: { path: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 align-middle text-xs text-muted-foreground">
      <TriangleAlertIcon aria-hidden className="size-3.5 shrink-0" />
      {`Source unavailable: ${path}`}
    </span>
  )
}

function CapturedImage({ path, alt }: LocalImageProps) {
  const capture = CAPTURES[path]
  if (capture === undefined || capture.previewSrc === '')
    return <CapturedSourceUnavailable path={path} />
  return <MessageImageThumb image={{ id: path, src: capture.previewSrc, alt: alt || path }} />
}

function CapturedFile({ path, children }: LocalFileProps) {
  const capture = CAPTURES[path]
  if (capture === undefined) return <CapturedSourceUnavailable path={path} />
  return (
    <a
      href={capture.downloadHref}
      download={capture.name}
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 align-middle text-xs font-medium text-foreground underline-offset-2 ring-1 ring-foreground/10 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    >
      <FileTextIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      {children ?? capture.name}
    </a>
  )
}

const meta = {
  title: 'AI/MessageResponse/CapturedFiles',
  component: MessageResponse,
  decorators: [
    (Story) => (
      <div className="w-[40rem] max-w-full text-sm leading-relaxed">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MessageResponse>

export default meta

type Story = StoryObj<typeof meta>

export const CapturedFiles: Story = {
  args: { children: RESPONSE },
  render: (args) => (
    <MessageResponse {...args} localFile={CapturedFile} localImage={CapturedImage} />
  ),
}
