import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'

import { Button } from '#components/button'

import { type CarouselImage, ImageCarouselDialog } from './image-carousel'

const svgOf = (label: string, fill: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"><rect width="960" height="540" fill="${fill}"/><text x="480" y="290" font-size="64" text-anchor="middle" fill="#eaeaea">${label}</text></svg>`,
  )}`

const IMAGES: readonly CarouselImage[] = [
  {
    id: 'one',
    alt: 'Variant A, doctor picker',
    path: '/atlas/home/context/scratch/mocks/variant-a.png',
    src: svgOf('One', '#303030'),
  },
  { id: 'two', alt: 'two.png', path: '/work/two.png', src: svgOf('Two', '#3a3a3a') },
  { id: 'three', alt: 'three.png' },
  { id: 'four', alt: 'four.png', failed: true },
]

function CarouselDemo({ images }: { images: readonly CarouselImage[] }) {
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Open gallery
      </Button>
      <ImageCarouselDialog
        images={images}
        index={index}
        open={open}
        onIndexChange={setIndex}
        onOpenChange={setOpen}
        onDownload={() => undefined}
      />
    </>
  )
}

const meta = {
  title: 'AI/Image Carousel',
  component: CarouselDemo,
  args: { images: IMAGES },
} satisfies Meta<typeof CarouselDemo>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const SingleImage: Story = { args: { images: IMAGES.slice(0, 1) } }
