'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'

// Overlay (not inline expansion) so opening it never changes the card's height
// and never pushes the rest of the grid row around.
export default function ShowtimesPopover({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={ref} className="static">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`text-[13px] font-bold px-2 py-1 rounded-md cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
          open ? 'bg-black text-white' : 'bg-white text-neutral-600 ring-1 ring-inset ring-neutral-200 hover:ring-neutral-400'
        }`}
      >
        {label}
      </button>

      {/* Hidden rather than unmounted: each chip inside owns its calendar modal's
          state, which would be lost if the panel unmounted while the modal is open. */}
      <div
        className={`${open ? 'block' : 'hidden'} absolute left-0 right-0 top-full z-20 mt-1 rounded-md bg-white p-3 shadow-lg ring-1 ring-neutral-200`}
      >
        {children}
      </div>
    </div>
  )
}
