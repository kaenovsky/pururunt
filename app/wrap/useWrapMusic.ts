'use client'
// Background music for the wrap: a short gapless loop played through Web Audio.
//
// - Nothing is downloaded until start() runs, which must be called from a user
//   gesture (browsers block audio otherwise; iOS also needs the AudioContext to
//   be created/resumed inside the gesture).
// - <audio loop> leaves a small gap between loops; an AudioBufferSourceNode with
//   loop=true repeats the decoded buffer seamlessly.
// - The volume follows the story state: ducked while paused/held, faded out on
//   the last slide, silent when muted. The mute choice is remembered.

import { useCallback, useEffect, useRef, useState } from 'react'

const STORAGE_KEY = 'wrap-muted'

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

export function useWrapMusic(src: string, { volume = 0.5, ducked, ended, hidden, defaultMuted = false }: Options) {
  const ctxRef = useRef<AudioContext | null>(null)
  const gainRef = useRef<GainNode | null>(null)
  const [muted, setMuted] = useState(defaultMuted)
  const [playing, setPlaying] = useState(false)

  // Saved choice wins over the default (read after mount: localStorage isn't available on the server).
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved !== null) setMuted(saved === '1')
  }, [])

  const target = muted ? 0 : ended ? 0 : ducked ? volume * 0.25 : volume

  const ramp = useCallback((value: number, seconds: number) => {
    const ctx = ctxRef.current
    const gain = gainRef.current
    if (!ctx || !gain) return
    const now = ctx.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(gain.gain.value, now)
    gain.gain.linearRampToValueAtTime(value, now + seconds)
  }, [])

  /** Call from a user gesture. Safe to call repeatedly. */
  const start = useCallback(() => {
    if (ctxRef.current) {
      if (ctxRef.current.state === 'suspended' && !document.hidden) void ctxRef.current.resume()
      return
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(ctx.destination)
    ctxRef.current = ctx
    gainRef.current = gain
    void ctx.resume()

    fetch(src)
      .then((r) => r.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => {
        if (ctx.state === 'closed') return
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.loop = true
        source.connect(gain)
        source.start()
        setPlaying(true)
      })
      .catch(() => {
        // No music is fine; the wrap works the same without it.
      })
  }, [src])

  useEffect(() => {
    if (!playing) return
    // Slow fade for the ending, gentle fade-in to full volume, quick for mute/duck.
    ramp(target, ended && !muted ? 4 : target === volume ? 1.2 : 0.4)
  }, [target, playing, ended, muted, volume, ramp])

  useEffect(() => {
    const ctx = ctxRef.current
    if (!ctx || ctx.state === 'closed') return
    if (hidden) void ctx.suspend()
    else void ctx.resume()
  }, [hidden])

  useEffect(() => () => void ctxRef.current?.close(), [])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      localStorage.setItem(STORAGE_KEY, m ? '0' : '1')
      return !m
    })
    start() // unmuting is a gesture too: make sure the music is loaded
  }, [start])

  return { muted, toggleMute, start }
}
