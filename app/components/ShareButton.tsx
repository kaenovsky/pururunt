'use client'
import { useState } from 'react'
import { Share2, Check } from 'lucide-react'
import { shareLink, absoluteUrl } from '@/lib/share'

interface ShareButtonProps {
  title: string
  /** Message shared along with the link */
  text?: string
  /** Site path, e.g. /film/12 */
  path: string
  /** icon: round, over posters · button: solid, in modals · light: outlined, on dark backgrounds */
  variant?: 'icon' | 'button' | 'light'
  className?: string
}

export default function ShareButton({ title, text, path, variant = 'icon', className = '' }: ShareButtonProps) {
  const [copied, setCopied] = useState(false)

  async function onClick(e: React.MouseEvent) {
    // Cards wrap the button in links: sharing shouldn't navigate. The icon variant is
    // always placed with `absolute`, which also anchors the "copied" label.
    e.preventDefault()
    e.stopPropagation()
    const outcome = await shareLink({ title, text, url: absoluteUrl(path) })
    if (outcome === 'copied') {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  if (variant === 'light') {
    return (
      <button type="button" onClick={onClick}
        className={`inline-flex items-center gap-2 rounded-full border border-white/40 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10 transition-colors ${className}`}>
        {copied ? <Check size={16} /> : <Share2 size={16} />}
        {copied ? 'Link copiado' : 'Compartir'}
      </button>
    )
  }

  if (variant === 'button') {
    return (
      <button type="button" onClick={onClick}
        className={`w-full flex items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 py-3 text-sm font-semibold text-white hover:bg-neutral-700 transition-colors ${className}`}>
        {copied ? <Check size={16} /> : <Share2 size={16} />}
        {copied ? 'Link copiado' : 'Compartir'}
      </button>
    )
  }

  return (
    <button type="button" onClick={onClick} aria-label={copied ? 'Link copiado' : `Compartir ${title}`} title={copied ? 'Link copiado' : 'Compartir'}
      className={`grid place-items-center size-8 rounded-full bg-white/90 text-neutral-900 shadow-sm backdrop-blur hover:bg-white transition-colors ${className}`}>
      {copied ? <Check size={14} /> : <Share2 size={14} />}
      {copied && (
        <span role="status" className="absolute top-full right-0 mt-1.5 whitespace-nowrap rounded bg-black px-2 py-1 text-[11px] font-medium text-white shadow-md">
          Link copiado
        </span>
      )}
    </button>
  )
}
