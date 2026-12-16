import { join } from 'node:path'
import { primitives } from '@dltech/atlas-ui/tokens'
import { ImageResponse } from 'next/og'
import { type home, previewPath, previewSize } from '../src/social'

const { graphite } = primitives.color
const font = await Bun.file(
  new URL(import.meta.resolve('@expo-google-fonts/geist/600SemiBold/Geist_600SemiBold.ttf')),
).arrayBuffer()

function Contours() {
  return (
    <svg
      aria-hidden="true"
      width="1200"
      height="630"
      viewBox="0 0 1200 630"
      style={{ position: 'absolute' }}
    >
      {Array.from({ length: 25 }, (_, i) => {
        const x = i * 19
        const path = `M${x - 150} -20 C${x - 450} 160 ${x - 40} 280 ${x - 300} 460 S${x - 370} 620 ${x - 400} 660`
        return (
          <g
            key={x}
            fill="none"
            stroke={graphite[400]}
            strokeOpacity={0.26 - i * 0.01}
            strokeWidth="1.5"
          >
            <path d={path} />
            <path d={path} transform="rotate(180 600 315)" />
          </g>
        )
      })}
    </svg>
  )
}

export async function writePreview({ url, title }: Pick<typeof home, 'url' | 'title'>) {
  const product = url.startsWith('/sdk/')
    ? 'Agent SDK'
    : url.startsWith('/cloud/')
      ? 'Atlas Cloud'
      : 'docs.byatlas.io'
  const image = new ImageResponse(
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: graphite[900],
        color: graphite[100],
        fontFamily: 'Geist',
        fontWeight: 600,
      }}
    >
      <Contours />
      <svg aria-hidden="true" width={196} height={196} viewBox="0 0 512 512" fill={graphite[100]}>
        <path d="M88 372 245 132q10-14 20 0l66 104-48 31-28-43-103 156q-4 5-12 5H96q-14 0-8-13Z" />
        <path d="M345 247 415 366q7 19-10 19h-43q-8 0-12-7l-60-98Z" />
      </svg>
      <div
        style={{
          display: 'flex',
          textAlign: 'center',
          maxWidth: 990,
          fontSize: title.length > 24 ? 76 : 80,
          letterSpacing: '-0.035em',
          lineHeight: 1.08,
          textWrap: 'balance',
        }}
      >
        {title}
      </div>
      <div
        style={{
          display: 'flex',
          marginTop: 36,
          marginBottom: 44,
          color: graphite[300],
          fontSize: 32,
          letterSpacing: '-0.02em',
        }}
      >
        {product}
      </div>
    </div>,
    { ...previewSize, fonts: [{ name: 'Geist', data: font, weight: 600 }] },
  )
  await Bun.write(join(import.meta.dir, '../public', previewPath(url)), await image.arrayBuffer())
}
