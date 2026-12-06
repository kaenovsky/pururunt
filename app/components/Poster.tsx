'use client'

import { useEffect, useRef, useState } from 'react'

export const POSTER_FALLBACK = '/foquito-no-img.png'

interface PosterProps {
  src: string | null | undefined
  alt: string
  className?: string
  loading?: 'lazy' | 'eager'
}

/**
 * Film poster with a branded fallback when there's no URL or the image fails
 * to load (e.g. expired newsletter links). Use it everywhere posters render.
 */
export default function Poster({ src, alt, className = '', loading }: PosterProps) {
  // Remember which src failed instead of a boolean, so a new src starts clean without an effect.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const ref = useRef<HTMLImageElement>(null)

  // The image can fail before hydration attaches onError; catch that case too.
  useEffect(() => {
    const img = ref.current
    if (img && img.complete && img.naturalWidth === 0 && src) setFailedSrc(src)
  }, [src])

  const showFallback = !src || failedSrc === src

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={showFallback ? POSTER_FALLBACK : src}
      alt={alt}
      loading={loading}
      onError={() => setFailedSrc(src ?? null)}
      className={className}
    />
  )
}
