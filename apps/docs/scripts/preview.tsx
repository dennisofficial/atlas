import { join } from 'node:path'
import { ImageResponse } from 'next/og'
import { type home, previewPath, previewSize } from '../src/social'

const mark = await Bun.file(
  join(import.meta.dir, '../../../assets/brand/atlas-bot-avatar.png'),
).arrayBuffer()
const logo = `data:image/png;base64,${Buffer.from(mark).toString('base64')}`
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
            stroke="#d97757"
            strokeOpacity={0.36 - i * 0.013}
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
        backgroundColor: '#272422',
        color: '#eeeae6',
        fontFamily: 'Geist',
        fontWeight: 600,
      }}
    >
      <Contours />
      <div
        style={{
          width: 196,
          height: 196,
          backgroundImage: `url(${logo})`,
          backgroundSize: 'contain',
        }}
      />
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
          color: '#bdb4ae',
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
