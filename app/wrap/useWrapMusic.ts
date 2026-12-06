'use client'
// Background music for the wrap: a short gapless loop played through Web Audio.
//
// - The file (~350 KB) is fetched and decoded as soon as the wrap opens, so it
//   plays instantly. The loop is scheduled right away on a suspended
//   AudioContext: a suspended context doesn't advance time, so the music and
//   its fade-in actually begin when the context resumes.
// - Browsers only let audio start after a user interaction with the page.
//   Arriving from the home banner (client-side navigation) already counts, so
//   we try to resume on mount and the music starts with the intro. Opening a
//   shared link directly needs one tap: `blocked` tells the UI to ask for it.
// - <audio loop> leaves a small gap between loops; an AudioBufferSourceNode with
//   loop=true repeats the decoded buffer seamlessly.
// - The volume follows the story state: ducked while paused/held, faded out on
//   the last slide, silent when muted. The mute choice is remembered.

import { useCallback, useEffect, useRef, useState } from 'react'

const STORAGE_KEY = 'wrap-muted'
const FADE_IN_S = 3

interface Options {
  /** Full volume (0..1) */
  volume?: number
  /** Story paused or held: play quieter instead of stopping */
  ducked: boolean
  /** Last slide reached: fade out */
  ended: boolean
  /** Tab hidden: suspend the audio context */
  hidden: boolean
  /** Default to muted when there's no saved choice (e.g. reduced motion) */
  defaultMuted?: boolean
}

type AudioState = 'pending' | 'blocked' | 'running' | 'unavailable'

export function useWrapMusic(src: string, { volume = 0.32, ducked, ended, hidden, defaultMuted = false }: Options) {
  const ctxRef = useRef<AudioContext | null>(null)
  const gainRef = useRef<GainNode | null>(null)
  const [muted, setMuted] = useState(defaultMuted)
  const [state, setState] = useState<AudioState>('pending')

  // Saved choice wins over the default (read after mount: localStorage isn't available on the server).
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only value read after mount, so hydration matches the server HTML
    if (saved !== null) setMuted(saved === '1')
  }, [])

  const target = muted || ended ? 0 : ducked ? volume * 0.25 : volume
  const targetRef = useRef(target)
  useEffect(() => {
    targetRef.current = target
  }, [target])

  const ramp = useCallback((value: number, seconds: number) => {
    const ctx = ctxRef.current
    const gain = gainRef.current
    if (!ctx || !gain) return
    const now = ctx.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(gain.gain.value, now)
    gain.gain.linearRampToValueAtTime(value, now + seconds)
  }, [])

  const syncState = useCallback(() => {
    const ctx = ctxRef.current
    if (!ctx) return
    if (ctx.state === 'running') setState('running')
    // A context we suspended ourselves (hidden tab) isn't "blocked".
    else if (!document.hidden) setState((s) => (s === 'running' ? s : 'blocked'))
  }, [])

  // Set up on mount: context, preload, schedule the loop, try to start.
  useEffect(() => {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection, only possible in the browser
      setState('unavailable')
      return
    }
    const ctx = new Ctx()
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(ctx.destination)
    ctxRef.current = ctx
    gainRef.current = gain
    ctx.onstatechange = syncState

    let cancelled = false
    fetch(src)
      .then((r) => r.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => {
        if (cancelled || ctx.state === 'closed') return
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.loop = true
        source.connect(gain)
        source.start()
        // Context time is frozen while suspended, so this fade plays once it resumes.
        gain.gain.setValueAtTime(0, ctx.currentTime)
        gain.gain.linearRampToValueAtTime(targetRef.current, ctx.currentTime + FADE_IN_S)
      })
      .catch(() => {
        // No music is fine; the wrap works the same without it.
      })

    // Works when the user already interacted with the site (e.g. clicked the home banner).
    ctx.resume().then(syncState, syncState)
    // Some browsers never settle the promise while blocked: decide after a moment.
    const t = setTimeout(syncState, 300)

    return () => {
      cancelled = true
      clearTimeout(t)
      void ctx.close()
    }
  }, [src, syncState])

  /** Call from a user gesture. Safe to call repeatedly. */
  const start = useCallback(() => {
    const ctx = ctxRef.current
    if (ctx && ctx.state === 'suspended' && !document.hidden) ctx.resume().then(syncState, syncState)
  }, [syncState])

  // Follow the story state once playing: slow fade for the ending, gentle return from duck, quick for mute.
  const running = state === 'running'
  const first = useRef(true)
  useEffect(() => {
    if (!running) return
    if (first.current) {
      first.current = false // the initial fade-in is already scheduled
      return
    }
    ramp(target, ended && !muted ? 4 : target === volume ? 1.2 : 0.4)
  }, [target, running, ended, muted, volume, ramp])

  useEffect(() => {
    const ctx = ctxRef.current
    if (!ctx || ctx.state === 'closed' || state !== 'running') return
    if (hidden) void ctx.suspend()
    else void ctx.resume()
  }, [hidden, state])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      localStorage.setItem(STORAGE_KEY, m ? '0' : '1')
      return !m
    })
    start() // the click is a gesture too
  }, [start])

  /** Music would play but the browser is waiting for a first interaction. */
  const blocked = state === 'blocked' && !muted

  return { muted, toggleMute, start, blocked }
}
