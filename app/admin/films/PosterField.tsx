'use client'
import { useRef, useState } from 'react'
import { Upload, CloudDownload, AlertTriangle } from 'lucide-react'
import Poster from '@/app/components/Poster'
import { isStablePosterUrl } from '@/lib/poster-url'
import { uploadPosterAction, mirrorPosterAction } from './actions'

interface PosterFieldProps {
  filmId?: number
  value: string
  onChange: (url: string) => void
}

function sourceLabel(url: string) {
  if (!url) return null
  try {
    const host = new URL(url).hostname
    if (host === 'image.tmdb.org') return { text: 'TMDB', warn: false }
    if (host.endsWith('.public.blob.vercel-storage.com')) return { text: 'foquito', warn: false }
    return { text: host, warn: true }
  } catch {
    return { text: 'URL inválida', warn: true }
  }
}

export default function PosterField({ filmId, value, onChange }: PosterFieldProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<'upload' | 'mirror' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const source = sourceLabel(value)

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy('upload')
    setError(null)
    const fd = new FormData()
    fd.set('file', file)
    const res = await uploadPosterAction(filmId ?? null, fd).catch((err) => ({ error: String(err?.message ?? err) }))
    setBusy(null)
    if ('error' in res) setError(res.error)
    else onChange(res.url)
  }

  async function mirror() {
    setBusy('mirror')
    setError(null)
    const res = await mirrorPosterAction(filmId ?? null, value).catch((err) => ({ error: String(err?.message ?? err) }))
    setBusy(null)
    if ('error' in res) setError(res.error)
    else onChange(res.url)
  }

  return (
    <div>
      <label className="form-label" htmlFor="posterUrl">Poster</label>
      <div className="flex items-start gap-4">
        <Poster src={value} alt="" className="w-20 aspect-2/3 rounded object-cover border border-neutral-200 shrink-0" />
        <div className="flex-1 min-w-0 space-y-2">
          <input id="posterUrl" name="posterUrl" type="url" value={value} placeholder="https://…"
            onChange={(e) => onChange(e.target.value)} className="form-input" />
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onFile} />
            <button type="button" disabled={busy !== null} onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-100 px-2.5 py-1.5 rounded-md disabled:opacity-40">
              <Upload size={13} /> {busy === 'upload' ? 'Subiendo…' : 'Subir imagen'}
            </button>
            {value && !isStablePosterUrl(value) && (
              <button type="button" disabled={busy !== null} onClick={mirror}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 px-2.5 py-1.5 rounded-md disabled:opacity-40">
                <CloudDownload size={13} /> {busy === 'mirror' ? 'Copiando…' : 'Copiar a foquito'}
              </button>
            )}
            {source && (
              <span className={`inline-flex items-center gap-1 text-[11px] ${source.warn ? 'text-amber-700' : 'text-neutral-500'}`}>
                {source.warn && <AlertTriangle size={12} />}
                {source.warn ? `Externo (${source.text}): puede dejar de funcionar` : `Alojado en ${source.text}`}
              </span>
            )}
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <p className="text-[11px] text-neutral-400">JPG, PNG o WebP, hasta 4 MB. El cambio se guarda con el formulario.</p>
        </div>
      </div>
    </div>
  )
}
