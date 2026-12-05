import { ImageResponse } from 'next/og'
import type { WrapData } from '@/lib/wrap/types'
import wrap2026 from '@/lib/wrap/data/2026.json'

const data = wrap2026 as WrapData

export const alt = `foquito ${data.year} envuelto`
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function Image() {
  const posters = data.top.map((f) => f.poster).filter((p): p is string => !!p).slice(0, 4)
  const nf = new Intl.NumberFormat('es-AR')

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          background: 'radial-gradient(120% 90% at 0% 0%, #D97706 0%, #0a0a0a 60%)',
          color: 'white',
          padding: '64px',
          gap: '48px',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1 }}>
          <div style={{ display: 'flex', fontSize: 40, color: '#FDE68A', fontStyle: 'italic' }}>foquito</div>
          <div style={{ display: 'flex', fontSize: 180, fontWeight: 900, lineHeight: 1, letterSpacing: '-0.05em' }}>{data.year}</div>
          <div style={{ display: 'flex', fontSize: 48, fontWeight: 900, textTransform: 'uppercase' }}>envuelto</div>
          <div style={{ display: 'flex', fontSize: 28, marginTop: 32, color: 'rgba(255,255,255,0.75)' }}>
            {`${data.totals.films} películas · ${nf.format(data.totals.screenings)} funciones · ${data.totals.cinemas} cines`}
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', width: 420, gap: 16, alignContent: 'center' }}>
          {posters.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" width={200} height={240} style={{ objectFit: 'cover', borderRadius: 8 }} />
          ))}
        </div>
      </div>
    ),
    size,
  )
}
