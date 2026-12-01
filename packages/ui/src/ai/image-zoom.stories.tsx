import type { Meta, StoryObj } from '@storybook/react'

import { ImageZoom } from './image-zoom'

const diagram = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="360"><rect width="960" height="360" fill="#303030"/><g fill="none" stroke="#eaeaea" stroke-width="2"><rect x="60" y="130" width="220" height="100" rx="16"/><rect x="370" y="130" width="220" height="100" rx="16"/><rect x="680" y="130" width="220" height="100" rx="16"/></g><path d="M280 180h90M590 180h90" stroke="#eaeaea" stroke-width="2"/></svg>`

const meta = {
  title: 'AI/Image Zoom',
  component: ImageZoom,
  args: {
    src: `data:image/svg+xml,${encodeURIComponent(diagram)}`,
    alt: 'diagram.svg',
  },
  decorators: [
    (Story) => (
      <div className="h-[32rem] w-full rounded-xl bg-popover ring-1 ring-border">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ImageZoom>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}
