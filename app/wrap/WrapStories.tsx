'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, X } from 'lucide-react'
import type { WrapData } from '@/lib/wrap/types'
import { buildSlides } from './slides'
import { useWrapMusic } from './useWrapMusic'

const SLIDE_MS = 6000
/** Press longer than this counts as "hold to pause" instead of a tap. */
const HOLD_MS = 180
/** Taps on the left share of the screen go back, the rest go forward. */
const BACK_ZONE = 0.3
/** "An der schönen blauen Donau", U.S. Marine Band (public domain, via Wikimedia Commons), 1:42–2:10 */
const MUSIC_SRC = '/wrap/danubio-azul.m4a'

export default function WrapStories({ data }: { data: WrapData }) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const [slides] = useState(() => buildSlides(data))
  const [index, setIndex] = useState(0)
  const [progress, setProgress] = useState(0) // 0..1 of the current slide
  const [paused, setPaused] = useState(false) // via button / space
  const [holding, setHolding] = useState(false) // press-and-hold
  const [hidden, setHidden] = useState(false) // tab not visible

  const isLast = index === slides.length - 1
  
  const music = useWrapMusic(MUSIC_SRC, {
    ducked: paused || holding,
    ended: isLast,
    hidden,
    defaultMuted: !!reduceMotion,
  })
  // Opened directly (no prior interaction): the intro waits, and the first tap starts the music instead of advancing.
  const [gateDone, setGateDone] = useState(false)
  const awaitingStart = music.blocked && !gateDone && index === 0
  const startMusic = music.start
  const begin = useCallback(() => {
    startMusic()
    setGateDone(true)
  }, [startMusic])

  const stopped = paused || holding || hidden || awaitingStart

  const goTo = useCallback(
    (next: number) => {
      setIndex(Math.max(0, Math.min(slides.length - 1, next)))
      setProgress(0)
    },
    [slides.length],
  )
  const next = useCallback(() => {
    if (index < slides.length - 1) goTo(index + 1)
    else setProgress(1)
  }, [index, slides.length, goTo])
  const prev = useCallback(() => goTo(index - 1), [index, goTo])
  const close = useCallback(() => router.push('/'), [router])

  // Timer: advances progress with rAF while not stopped.
  const finished = isLast && progress >= 1
  useEffect(() => {
    if (stopped || finished) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = now - last
      last = now
      setProgress((p) => Math.min(1, p + dt / SLIDE_MS))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [stopped, finished])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- advancing when the slide timer completes
    if (progress >= 1 && !isLast) next()
  }, [progress, isLast, next])

  // Pause when the tab is hidden.
  useEffect(() => {
    const onVis = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // Keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (awaitingStart && ['ArrowRight', ' ', 'Enter'].includes(e.key)) {
        e.preventDefault()
        begin()
        return
      }
      startMusic()
      // Let focused buttons/links handle space/enter natively (avoids double toggles).
      if ((e.key === ' ' || e.key === 'Enter') && (e.target as Element).closest('button, a')) return
      if (e.key === 'ArrowRight') next()
      else if (e.key === 'ArrowLeft') prev()
      else if (e.key === ' ') {
        e.preventDefault()
        setPaused((p) => !p)
      } else if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, prev, close, startMusic, awaitingStart, begin])

  // Preload posters so slides don't pop in.
  useEffect(() => {
    const urls = new Set<string>()
    for (const f of [data.filmOfYear, ...data.top, data.longest, data.decades?.oldest]) {
      if (f?.poster) urls.add(f.poster)
    }
    urls.forEach((src) => {
      const img = new Image()
      img.src = src
    })
  }, [data])

  // Tap vs hold on the story surface.
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const didHold = useRef(false)
  const isInteractive = (e: React.PointerEvent) =>
    !!(e.target as Element).closest('[data-interactive]')
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || isInteractive(e)) return
    didHold.current = false
    holdTimer.current = setTimeout(() => {
      didHold.current = true
      setHolding(true)
    }, HOLD_MS)
  }
  const endPress = (e: React.PointerEvent, cancelled = false) => {
    if (!holdTimer.current && !didHold.current) return // press started on an interactive element
    // First tap starts the music (pointerup counts as a user gesture on touch screens too).
    if (!cancelled && awaitingStart && !didHold.current) {
      if (holdTimer.current) clearTimeout(holdTimer.current)
      holdTimer.current = null
      begin()
      return
    }
    if (!cancelled) music.start()
    if (holdTimer.current) clearTimeout(holdTimer.current)
    holdTimer.current = null
    if (didHold.current) {
      didHold.current = false
      setHolding(false)
      return
    }
    if (cancelled) return
    const rect = e.currentTarget.getBoundingClientRect()
    if ((e.clientX - rect.left) / rect.width < BACK_ZONE) prev()
    else next()
  }

  const Slide = slides[index]

  return (
    <div className="fixed inset-0 bg-black flex items-center justify-center select-none overflow-hidden">
      {/* Desktop arrows */}
      <button
        onClick={() => { music.start(); prev() }}
        disabled={index === 0}
        aria-label="Anterior"
        className="hidden sm:flex absolute left-[calc(50%-min(90dvh,860px)*0.28125-4rem)] p-2 rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-0 transition"
      >
        <ChevronLeft size={24} />
      </button>
      <button
        onClick={() => { if (awaitingStart) begin(); else { music.start(); next() } }}
        disabled={isLast}
        aria-label="Siguiente"
        className="hidden sm:flex absolute right-[calc(50%-min(90dvh,860px)*0.28125-4rem)] p-2 rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-0 transition"
      >
        <ChevronRight size={24} />
      </button>

      <div
        className="relative w-full h-dvh sm:h-[min(90dvh,860px)] sm:w-auto sm:aspect-9/16 sm:rounded-2xl overflow-hidden bg-zinc-950 text-white cursor-pointer"
        style={{ WebkitTouchCallout: 'none', touchAction: 'manipulation' }}
        onPointerDown={onPointerDown}
        onPointerUp={(e) => endPress(e)}
        onPointerCancel={(e) => endPress(e, true)}
        onPointerLeave={(e) => endPress(e, true)}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Slide */}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={index}
            className="absolute inset-0"
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
            transition={{ duration: reduceMotion ? 0.15 : 0.35, ease: 'easeOut' }}
          >
            <Slide data={data} paused={stopped} reduceMotion={!!reduceMotion} restart={() => goTo(0)} awaitingStart={awaitingStart} />
          </motion.div>
        </AnimatePresence>

        {/* Chrome: progress bars + controls. Fades out while holding, like IG. */}
        <div
          className={`absolute inset-x-0 top-0 z-20 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] bg-linear-to-b from-black/50 to-transparent transition-opacity duration-200 ${
            holding ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div className="flex gap-1">
            {slides.map((_, i) => (
              <div key={i} className="h-0.5 flex-1 rounded-full bg-white/30 overflow-hidden">
                <div
                  className="h-full bg-white"
                  style={{ width: `${i < index ? 100 : i === index ? progress * 100 : 0}%` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-xl leading-none" aria-label="foquito">💡</span>
            <div className="flex items-center gap-1" data-interactive>
              <button
                onClick={music.toggleMute}
                aria-label={music.muted ? 'Activar sonido' : 'Silenciar'}
                className="p-2 rounded-full hover:bg-white/10"
              >
                {music.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
              <button
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Reanudar' : 'Pausar'}
                className="p-2 rounded-full hover:bg-white/10"
              >
                {paused ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}
              </button>
              <button onClick={close} aria-label="Cerrar" className="p-2 rounded-full hover:bg-white/10">
                <X size={20} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
