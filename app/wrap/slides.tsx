'use client'

import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import Link from 'next/link'
import { animate, motion } from 'framer-motion'
import { Check, RotateCcw, Share2 } from 'lucide-react'
import type { WrapData, WrapFilm } from '@/lib/wrap/types'

export interface SlideProps {
  data: WrapData
  paused: boolean
  reduceMotion: boolean
  restart: () => void
  /** Intro only: the browser needs a first tap before the music can play */
  awaitingStart?: boolean
}
export type Slide = ComponentType<SlideProps>

// ── Formatting ─────────────────────────────────────────────────────────────

const nf = new Intl.NumberFormat('es-AR')
const fmt = (n: number) => nf.format(n)

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const MONTH_INITIALS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']

function formatDay(iso: string) {
  const d = new Date(`${iso}T12:00:00`)
  return d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
}

function formatDuration(min: number) {
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

// ── Building blocks ────────────────────────────────────────────────────────

/** Staggered entrance for slide content. */
function Rise({ delay = 0, children, className }: { delay?: number; children: ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  )
}

function CountUp({ value, reduceMotion, duration = 1.6, delay = 0.2 }: { value: number; reduceMotion: boolean; duration?: number; delay?: number }) {
  const [n, setN] = useState(reduceMotion ? value : 0)
  useEffect(() => {
    if (reduceMotion) return
    const controls = animate(0, value, { duration, delay, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => setN(Math.round(v)) })
    return () => controls.stop()
  }, [value, reduceMotion, duration, delay])
  return <span className="tabular-nums">{fmt(n)}</span>
}

/** Full-bleed slide frame with a colored glow backdrop. */
function Frame({ glow, children, className = '' }: { glow: string; children: ReactNode; className?: string }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-zinc-950">
      <div
        className="absolute inset-0 opacity-90"
        style={{ background: `radial-gradient(120% 70% at 50% 0%, ${glow} 0%, transparent 60%), radial-gradient(90% 60% at 100% 100%, ${glow}55 0%, transparent 70%)` }}
      />
      <div className={`relative h-full flex flex-col px-7 pt-28 pb-12 ${className}`}>{children}</div>
    </div>
  )
}

function Kicker({ children }: { children: ReactNode }) {
  return <p className="text-xs font-bold uppercase tracking-[0.25em] text-white/60 mb-4">{children}</p>
}

function Poster({ film, className = '' }: { film: WrapFilm; className?: string }) {
  if (!film.poster) {
    return (
      <div className={`flex items-center justify-center bg-white/10 rounded-md p-3 text-center text-xs font-bold ${className}`}>
        {film.title}
      </div>
    )
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={film.poster} alt={film.title} draggable={false} className={`object-cover rounded-md shadow-2xl ${className}`} />
}

function BlurredPoster({ film }: { film: WrapFilm }) {
  if (!film.poster) return null
  return (
    <div
      className="absolute inset-0 bg-cover bg-center opacity-40 blur-2xl scale-125"
      style={{ backgroundImage: `url(${film.poster})` }}
    />
  )
}

// ── Slides ─────────────────────────────────────────────────────────────────

const Intro: Slide = ({ data, awaitingStart }) => (
  <Frame glow="#D97706" className="justify-center items-center text-center">
    <Rise>
      <motion.div
        className="text-7xl mb-6"
        animate={{ rotate: [0, -8, 8, -4, 0] }}
        transition={{ delay: 0.6, duration: 1.2 }}
      >
        🌯
      </motion.div>
    </Rise>
    <Rise delay={0.2}>
      <p className="text-5xl font-black tracking-tight text-amber-200">wrapcito</p>
      <h1 className="text-8xl font-black tracking-tighter leading-none mt-1">{data.year}</h1>
    </Rise>
    <Rise delay={0.6}>
      <p className="mt-8 text-white/70 max-w-64 mx-auto">El año en los cines chiquitos de Buenos Aires.</p>
    </Rise>
    <Rise delay={1} className="absolute bottom-10 inset-x-0">
      {awaitingStart ? (
        <motion.p
          className="text-sm font-bold text-amber-200"
          animate={{ opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 1.8, repeat: Infinity }}
        >
          🔊 Tocá para empezar
        </motion.p>
      ) : (
        <p className="text-xs text-white/40">Tocá para avanzar · mantené para pausar</p>
      )}
    </Rise>
  </Frame>
)

const Totals: Slide = ({ data, reduceMotion }) => (
  <Frame glow="#7C3AED" className="justify-center">
    <Rise>
      <Kicker>Este año pasaron</Kicker>
    </Rise>
    <Rise delay={0.15}>
      <p className="text-8xl font-black tracking-tighter leading-none">
        <CountUp value={data.totals.films} reduceMotion={reduceMotion} />
      </p>
      <p className="text-2xl font-bold mt-1">películas</p>
    </Rise>
    <Rise delay={0.5} className="mt-10">
      <p className="text-6xl font-black tracking-tighter leading-none text-violet-300">
        <CountUp value={data.totals.screenings} reduceMotion={reduceMotion} delay={0.5} />
      </p>
      <p className="text-xl font-bold mt-1">funciones</p>
    </Rise>
    <Rise delay={0.9} className="mt-10">
      <p className="text-lg text-white/70">
        en los <span className="font-black text-white">{data.totals.cinemas} cines</span> de foquito.
      </p>
    </Rise>
  </Frame>
)

const FilmOfYear: Slide = ({ data }) => {
  const film = data.filmOfYear
  const inAll = film.cinemas.length === data.totals.cinemas
  return (
    <div className="absolute inset-0 overflow-hidden bg-zinc-950">
      <BlurredPoster film={film} />
      <div className="absolute inset-0 bg-linear-to-t from-black via-black/40 to-black/60" />
      <div className="relative h-full flex flex-col items-center justify-center px-7 pt-20 pb-12 text-center">
        <Rise>
          <Kicker>La peli del año</Kicker>
        </Rise>
        <div className="relative">
          <motion.div
            initial={{ opacity: 0, scale: 0.85, rotate: -4 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ delay: 0.2, duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          >
            <Poster film={film} className="w-44 aspect-2/3" />
          </motion.div>
          {film.directorPhoto && (
            <motion.div
              role="img"
              aria-label={film.director ?? ''}
              // Portraits are 2:3 with the face in the upper third: fit the width and center the face.
              style={{ backgroundImage: `url(${film.directorPhoto})`, backgroundSize: '100%', backgroundPosition: '50% 18%' }}
              className="absolute -bottom-6 -right-10 w-24 h-24 rounded-full bg-no-repeat border-4 border-zinc-950 shadow-2xl"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.7, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            />
          )}
        </div>
        <Rise delay={0.6} className="mt-8">
          <h2 className="text-3xl font-black tracking-tight leading-tight">{film.title}</h2>
          {film.director && <p className="text-white/60 mt-1">{film.director}</p>}
        </Rise>
        <Rise delay={0.9} className="mt-5">
          <p className="text-lg">
            <span className="font-black text-amber-300">{fmt(film.screenings)} funciones</span>
            {' entre '}
            <span className="font-black">{inAll ? `los ${film.cinemas.length} cines` : `${film.cinemas.length} cines`}</span>
          </p>
        </Rise>
      </div>
    </div>
  )
}

const filmMeta = (film: WrapFilm) => [film.director, film.genres?.[0]].filter(Boolean).join(' · ')

const Top: Slide = ({ data }) => {
  const [first, ...rest] = data.top
  return (
    <Frame glow="#DC2626" className="pt-24!">
      <Rise>
        <Kicker>Las que más se proyectaron</Kicker>
      </Rise>
      {first && (
        <motion.div
          className="flex gap-4 items-end"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.15, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="relative shrink-0 mt-4">
            <Poster film={first} className="w-32 aspect-2/3" />
            <span className="absolute -top-3 -left-3 w-10 h-10 rounded-full bg-red-500 flex items-center justify-center text-xl font-black shadow-lg">1</span>
          </div>
          <div className="min-w-0 pb-1">
            <h2 className="text-2xl font-black tracking-tight leading-tight">{first.title}</h2>
            <p className="text-sm text-white/60 mt-1">{filmMeta(first)}</p>
            <p className="text-red-300 font-black mt-2">{fmt(first.screenings)} funciones</p>
          </div>
        </motion.div>
      )}
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 mt-7">
        {rest.map((film, i) => (
          <Rise key={film.id} delay={0.5 + i * 0.12}>
            <div className="flex gap-2.5">
              <div className="relative shrink-0">
                <Poster film={film} className="w-12 aspect-2/3 text-[6px]! p-0.5!" />
                <span className="absolute -top-2 -left-2 w-6 h-6 rounded-full bg-white text-black flex items-center justify-center text-xs font-black">{i + 2}</span>
              </div>
              <div className="min-w-0">
                <p className="font-bold text-xs leading-tight line-clamp-2">{film.title}</p>
                <p className="text-[10px] text-white/50 mt-0.5 line-clamp-2">{filmMeta(film)}</p>
                <p className="text-[11px] text-red-300 font-bold mt-0.5 tabular-nums">{fmt(film.screenings)}</p>
              </div>
            </div>
          </Rise>
        ))}
      </div>
    </Frame>
  )
}

const Cinemas: Slide = ({ data }) => {
  const most = data.cinemas[0]
  const varied = [...data.cinemas].sort((a, b) => b.films - a.films)[0]
  const max = most.screenings
  return (
    <Frame glow="#059669">
      <Rise>
        <Kicker>Los cines</Kicker>
        <h2 className="text-3xl font-black tracking-tight leading-tight">
          {most.name} dio más funciones.
          {varied.name !== most.name && <span className="text-emerald-300"> {varied.name}, más variedad.</span>}
        </h2>
      </Rise>
      <div className="flex-1 flex items-end gap-3 mt-6 min-h-0">
        {data.cinemas.map((c, i) => (
          <div key={c.name} className="flex-1 flex flex-col justify-end h-full">
            <Rise delay={0.6 + i * 0.15}>
              <p className="text-2xl font-black tabular-nums text-center">{fmt(c.screenings)}</p>
              <p className="text-[10px] text-white/50 text-center mb-2">funciones</p>
            </Rise>
            <motion.div
              className={`w-full rounded-t-lg ${i === 0 ? 'bg-emerald-400' : 'bg-emerald-400/40'}`}
              initial={{ height: 0 }}
              animate={{ height: `${(c.screenings / max) * 70}%` }}
              transition={{ delay: 0.3 + i * 0.15, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            />
            <p className="font-bold text-sm text-center mt-2 leading-tight">{c.name}</p>
            <p className="text-[11px] text-white/60 text-center">{fmt(c.films)} títulos</p>
          </div>
        ))}
      </div>
    </Frame>
  )
}

const Favorites: Slide = ({ data }) => {
  const fav = data.favorites
  return (
    <Frame glow="#0891B2">
      <Rise>
        <Kicker>Cada sala es un mundo</Kicker>
        <h2 className="text-3xl font-black tracking-tight leading-tight mb-6">Favoritas por cine</h2>
      </Rise>
      <div className="space-y-3">
        {fav.cinemas.map((c, i) => (
          <Rise key={c.name} delay={0.3 + i * 0.15}>
            <div className="flex items-center gap-4 rounded-2xl bg-white/[0.07] border border-white/10 p-3">
              <Poster film={c.film} className="w-14 aspect-2/3 shrink-0 text-[6px]!" />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] uppercase tracking-widest text-white/50">{c.name}</p>
                <p className="font-black leading-tight line-clamp-2">{c.film.title}</p>
                <p className="text-sm text-cyan-300 font-bold tabular-nums mt-0.5">{fmt(c.screeningsHere)} funciones</p>
              </div>
            </div>
          </Rise>
        ))}
      </div>
      {fav.inAll > 0 && (
        <Rise delay={0.9} className="mt-6">
          <p className="text-white/70">
            Y <span className="font-black text-white">{fmt(fav.inAll)}</span> películas pasaron por los {data.totals.cinemas}.
          </p>
        </Rise>
      )}
    </Frame>
  )
}

const Languages: Slide = ({ data }) => {
  const items = data.languages ?? []
  const max = items[0]?.count ?? 1
  // Word cloud: size by square root so the leader doesn't swallow the rest.
  const size = (n: number) => 1.1 + 2.6 * Math.sqrt(n / max)
  const tints = ['text-pink-200', 'text-pink-300', 'text-fuchsia-300', 'text-rose-300', 'text-pink-400']
  return (
    <Frame glow="#DB2777" className="justify-center">
      <Rise>
        <Kicker>Lo que más se escuchó</Kicker>
      </Rise>
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2 mt-4">
        {items.map((it, i) => (
          <motion.span
            key={it.name}
            className={`font-black tracking-tight leading-none ${tints[i % tints.length]}`}
            style={{ fontSize: `${size(it.count)}rem` }}
            initial={{ opacity: 0, y: 20, rotate: i % 2 ? 3 : -3 }}
            animate={{ opacity: 1, y: 0, rotate: 0 }}
            transition={{ delay: 0.2 + i * 0.15, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            {it.name}
            <sup className="text-xs font-bold text-white/50 ml-1 align-super">{it.count}</sup>
            {!!it.codes?.length && (
              <span className="block text-base leading-none mt-1.5 tracking-normal" aria-hidden>
                {it.codes.slice(0, 6).map(flag).join(' ')}
              </span>
            )}
          </motion.span>
        ))}
      </div>
      <Rise delay={1.2} className="mt-10">
        <p className="text-white/60 text-sm">
          Según el idioma original de cada película. Las banderas son el país que la produjo, que no siempre es donde se habla.
        </p>
      </Rise>
    </Frame>
  )
}

/** "AR" → 🇦🇷 (regional indicator letters). Historical codes (SU, YU…) have no flag. */
function flag(code?: string) {
  if (!code || !/^[A-Z]{2}$/.test(code) || ['SU', 'XC', 'YU', 'XG', 'DD'].includes(code)) return ''
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
}

const Countries: Slide = ({ data }) => {
  const c = data.countries!
  const several = c.top.filter((it) => it.count > 1)
  const single = c.top.filter((it) => it.count === 1)
  return (
    <Frame glow="#2563EB">
      <Rise>
        <Kicker>De dónde vinieron</Kicker>
      </Rise>
      <motion.div
        className="flex items-center gap-5"
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.15, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="text-8xl leading-none">{flag(c.home.code)}</span>
        <div>
          <p className="text-3xl font-black tracking-tight leading-tight">{fmt(c.home.count)} argentinas</p>
          <p className="text-blue-300 font-bold">cine nacional en pantalla</p>
        </div>
      </motion.div>
      <Rise delay={0.4} className="mt-8 mb-3">
        <p className="text-lg">
          y <span className="font-black">{fmt(c.foreignFilms)} extranjeras</span> de {fmt(c.foreignCountries)} países
        </p>
      </Rise>
      <div className="grid grid-cols-3 gap-2">
        {several.map((it, i) => (
          <Rise key={it.name} delay={0.6 + i * 0.05}>
            <div className="rounded-xl bg-white/10 px-2 py-2 flex items-center gap-2">
              <span className="text-2xl leading-none">{flag(it.code) || '🌍'}</span>
              <div className="min-w-0">
                <p className="font-bold text-[11px] leading-tight truncate">{it.name}</p>
                <p className="text-[10px] text-white/60 tabular-nums">
                  {fmt(it.count)} {it.count === 1 ? 'película' : 'películas'}
                </p>
              </div>
            </div>
          </Rise>
        ))}
      </div>
      {single.length > 0 && (
        <Rise delay={0.6 + several.length * 0.05 + 0.1} className="mt-4">
          <p className="text-[11px] uppercase tracking-widest text-white/40 mb-1.5">Con una película cada uno</p>
          <p className="text-2xl leading-snug" title={single.map((it) => it.name).join(', ')}>
            {single.map((it) => flag(it.code) || '🌍').join(' ')}
          </p>
        </Rise>
      )}
    </Frame>
  )
}

/** SVG path for a pie wedge from angle a0 to a1 (radians, 0 = 12 o'clock). */
function wedge(a0: number, a1: number, r = 50) {
  const pt = (a: number) => [50 + r * Math.sin(a), 50 - r * Math.cos(a)].map((n) => n.toFixed(3)).join(' ')
  return `M50 50 L${pt(a0)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(a1)} Z`
}

const Genres: Slide = ({ data }) => {
  const items = data.genres ?? []
  const colors = ['#FACC15', '#FB923C', '#F472B6', '#A78BFA', '#34D399']
  const sum = items.reduce((a, g) => a + g.count, 0) || 1
  const [first] = items
  const angle = (n: number) => (n / sum) * 2 * Math.PI
  const slices = items.map((g, i) => {
    const before = items.slice(0, i).reduce((a, x) => a + x.count, 0)
    return { g, i, color: colors[i % colors.length], d: wedge(angle(before), angle(before + g.count)) }
  })
  return (
    <Frame glow="#CA8A04">
      <Rise>
        <Kicker>Lo que más se vio</Kicker>
        {first && (
          <h2 className="text-3xl font-black tracking-tight leading-tight">
            Quiero <span className="text-yellow-300">{first.name.toLowerCase()}</span>
          </h2>
        )}
      </Rise>
      <svg viewBox="0 0 100 100" className="w-56 h-56 mx-auto mt-6 overflow-visible">
        {slices.map((s) => (
          <motion.path
            key={s.g.name}
            d={s.d}
            fill={s.color}
            stroke="#09090b"
            strokeWidth="0.8"
            style={{ transformOrigin: '50px 50px' }}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.3 + s.i * 0.15, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
      </svg>
      <div className="mt-7 grid grid-cols-2 gap-x-4 gap-y-2.5">
        {items.map((g, i) => (
          <Rise key={g.name} delay={0.9 + i * 0.1}>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full shrink-0" style={{ background: colors[i % colors.length] }} />
              <p className="font-bold text-sm flex-1 truncate">{g.name}</p>
              <p className="text-xs text-white/60 tabular-nums">{fmt(g.count)}</p>
            </div>
          </Rise>
        ))}
      </div>
      <Rise delay={1.5} className="mt-5">
        <p className="text-xs text-white/40">Una película puede tener más de un género.</p>
      </Rise>
    </Frame>
  )
}

const Decades: Slide = ({ data }) => {
  const dec = data.decades!
  const max = Math.max(...dec.decades.map((d) => d.count))
  const ct = dec.contrast
  return (
    <Frame glow="#9333EA">
      <Rise>
        <Kicker>Cine de todas las épocas</Kicker>
        <h2 className="text-3xl font-black tracking-tight leading-tight mb-2">
          {fmt(ct.recent)} estrenos, <span className="text-purple-300">{fmt(ct.older)} con más de {ct.olderAge} años</span>
        </h2>
        <p className="text-white/60 mb-6">
          Así se repartieron las décadas anteriores:
        </p>
      </Rise>
      <div className="flex items-end gap-2 h-32">
        {dec.decades.map((d, i) => (
          <div key={d.name} className="flex-1 flex flex-col items-center justify-end h-full">
            <span className="text-xs font-bold text-purple-200 mb-1 tabular-nums">{d.count}</span>
            <motion.div
              className="w-full rounded-t-sm bg-purple-400"
              initial={{ height: 0 }}
              animate={{ height: `${(d.count / max) * 100}%` }}
              transition={{ delay: 0.3 + i * 0.06, duration: 0.7, ease: 'easeOut' }}
            />
            <span className="text-[11px] text-white/60 mt-1">{d.name.replace(/^19|^20/, "'")}</span>
          </div>
        ))}
      </div>
      <Rise delay={1} className="mt-7">
        <p className="text-[11px] uppercase tracking-widest text-white/40 mb-2">La más veterana</p>
        <div className="flex items-start gap-4">
          <Poster film={dec.oldest} className="w-20 aspect-2/3 shrink-0" />
          <div className="min-w-0">
            <p className="font-black text-xl leading-tight">{dec.oldest.title}</p>
            {dec.oldest.originalTitle && dec.oldest.originalTitle.toLowerCase() !== dec.oldest.title.toLowerCase() && (
              <p className="text-xs text-white/50 italic">{dec.oldest.originalTitle}</p>
            )}
            <p className="text-sm text-white/70 mt-1">
              <span className="font-black text-purple-300">{dec.oldest.year}</span>
              {[dec.oldest.director, dec.oldest.country, dec.oldest.durationMinutes && `${dec.oldest.durationMinutes} min`]
                .filter(Boolean).map((x) => ` · ${x}`).join('')}
            </p>
          </div>
        </div>
        {dec.oldest.synopsis && <p className="text-xs text-white/60 leading-relaxed mt-3 line-clamp-4">{dec.oldest.synopsis}</p>}
      </Rise>
    </Frame>
  )
}

const Classics: Slide = ({ data }) => {
  const cl = data.classics!
  return (
    <Frame glow="#B45309">
      <Rise>
        <Kicker>Clásicos en pantalla grande</Kicker>
        <h2 className="text-3xl font-black tracking-tight leading-tight mb-6">
          {fmt(cl.total)} clásicos volvieron
        </h2>
        <p className="text-white/60 -mt-4 mb-6">Películas de {cl.from} a {cl.to}.</p>
      </Rise>
      <div className="grid grid-cols-3 gap-3">
        {cl.top.map((film, i) => (
          <Rise key={film.id} delay={0.2 + i * 0.1}>
            <Poster film={film} className="w-full aspect-2/3 text-[9px]!" />
            <p className="mt-1.5 text-[11px] font-bold leading-tight line-clamp-2">{film.title}</p>
            <p className="text-[11px] text-amber-300 tabular-nums">
              {film.year} · {fmt(film.screenings)} {film.screenings === 1 ? 'función' : 'funciones'}
            </p>
          </Rise>
        ))}
      </div>
    </Frame>
  )
}

const Adaptations: Slide = ({ data }) => {
  const ad = data.adaptations!
  return (
    <Frame glow="#BE123C">
      <Rise>
        <Kicker>De la página a la pantalla</Kicker>
        <h2 className="text-3xl font-black tracking-tight leading-tight mb-6">
          {fmt(ad.books)} películas salieron de un libro
        </h2>
      </Rise>
      <div className="grid grid-cols-3 gap-3">
        {ad.top.map((film, i) => (
          <Rise key={film.id} delay={0.2 + i * 0.1}>
            <Poster film={film} className="w-full aspect-2/3 text-[9px]!" />
            <p className="mt-1.5 text-[11px] font-bold leading-tight line-clamp-2">{film.title}</p>
            {film.director && <p className="text-[11px] text-rose-300 leading-tight line-clamp-1">{film.director}</p>}
          </Rise>
        ))}
      </div>
      {ad.trueStories > 0 && (
        <Rise delay={1} className="mt-6">
          <p className="text-white/70">
            Y <span className="font-black text-white">{fmt(ad.trueStories)}</span> se basaron en hechos reales.
          </p>
        </Rise>
      )}
    </Frame>
  )
}

const Remakes: Slide = ({ data }) => {
  const items = data.remakes!
  return (
    <Frame glow="#65A30D">
      <Rise>
        <Kicker>Otra vez, pero distinta</Kicker>
        <h2 className="text-3xl font-black tracking-tight leading-tight mb-8">Remakes</h2>
      </Rise>
      <div className="space-y-7">
        {items.map(({ film, original }, i) => {
          const base = 0.3 + i * 0.35
          return (
            <div key={film.id} className="flex items-center gap-4">
              {/* Poster stack: the original, faded and tilted, with the remake landing on top */}
              <div className="relative w-28 h-24 shrink-0">
                <motion.div
                  className="absolute left-0 top-1 w-14"
                  initial={{ opacity: 0, rotate: 0 }}
                  animate={{ opacity: 1, rotate: -7 }}
                  transition={{ delay: base, duration: 0.5 }}
                >
                  {original.poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={original.poster} alt={original.title} draggable={false} className="w-full aspect-2/3 object-cover rounded-md grayscale sepia-[.35] opacity-80" />
                  ) : (
                    <div className="w-full aspect-2/3 rounded-md bg-white/10" />
                  )}
                </motion.div>
                <motion.div
                  className="absolute left-12 top-0 w-14"
                  initial={{ opacity: 0, x: 40, rotate: 12 }}
                  animate={{ opacity: 1, x: 0, rotate: 4 }}
                  transition={{ delay: base + 0.3, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Poster film={film} className="w-full aspect-2/3 text-[6px]! ring-2 ring-lime-300/70" />
                </motion.div>
              </div>
              <Rise delay={base + 0.2} className="flex-1 min-w-0">
                <p className="font-mono text-xl font-bold tabular-nums leading-none">
                  <span className="text-white/40">{original.year}</span>
                  <span className="text-white/30 mx-1.5">→</span>
                  <span className="text-lime-300">{film.year}</span>
                </p>
                <p className="font-black leading-tight mt-1.5 line-clamp-2">{film.title}</p>
                <p className="text-[11px] text-white/60 leading-snug mt-0.5">
                  de <span className="italic text-white/80">{original.title}</span>
                  {[original.director, original.country].filter(Boolean).map((x) => ` · ${x}`).join('')}
                </p>
              </Rise>
            </div>
          )
        })}
      </div>
    </Frame>
  )
}

const Longest: Slide = ({ data }) => {
  const film = data.longest!
  return (
    <div className="absolute inset-0 overflow-hidden bg-zinc-950">
      <BlurredPoster film={film} />
      <div className="absolute inset-0 bg-linear-to-t from-black via-black/60 to-black/70" />
      <div className="relative h-full flex flex-col justify-center px-7 pt-20 pb-12">
        <Rise>
          <Kicker>La maratón del año</Kicker>
        </Rise>
        <Rise delay={0.1}>
          <p className="text-xs text-white/50 -mt-2 mb-3">Película más larga</p>
        </Rise>
        <Rise delay={0.15}>
          <p className="text-6xl font-black tracking-tighter leading-none text-orange-300">{formatDuration(film.durationMinutes!)}</p>
        </Rise>
        <Rise delay={0.5} className="mt-8 flex items-center gap-4">
          <Poster film={film} className="w-24 aspect-2/3 shrink-0" />
          <div>
            <h2 className="text-2xl font-black tracking-tight leading-tight">{film.title}</h2>
            {film.director && <p className="text-white/60 mt-1">{film.director}</p>}
          </div>
        </Rise>
        <Rise delay={0.9} className="mt-8">
          <blockquote className="text-white/80 italic text-lg leading-snug">
            “El tiempo es la sustancia de que estoy hecho.”
          </blockquote>
          <p className="text-white/50 text-sm mt-2">— Jorge Luis Borges</p>
        </Rise>
      </div>
    </div>
  )
}

const Rhythm: Slide = ({ data }) => {
  const { monthly, busiestDay, topHour } = data.rhythm
  const max = Math.max(...monthly)
  const peak = monthly.indexOf(max)
  return (
    <Frame glow="#EA580C">
      <Rise>
        <Kicker>El ritmo del año</Kicker>
        <h2 className="text-3xl font-black tracking-tight leading-tight">
          <span className="capitalize text-orange-300">{MONTHS[peak]}</span> fue el mes más cargado
        </h2>
        <p className="text-white/60 mt-1">{fmt(max)} funciones</p>
      </Rise>
      <div className="mt-6 flex items-end gap-1 h-36">
        {monthly.map((n, i) => (
          <div key={i} className="flex-1 flex flex-col items-center justify-end h-full">
            <motion.div
              className={`w-full rounded-t-sm ${i === peak ? 'bg-orange-400' : 'bg-white/25'}`}
              initial={{ height: 0 }}
              animate={{ height: `${(n / max) * 100}%` }}
              transition={{ delay: 0.3 + i * 0.05, duration: 0.6, ease: 'easeOut' }}
            />
            <span className="text-[10px] text-white/50 mt-1">{MONTH_INITIALS[i]}</span>
          </div>
        ))}
      </div>
      <div className="mt-8 space-y-5">
        <Rise delay={1}>
          <p className="text-sm text-white/60">El día con más funciones</p>
          <p className="text-xl font-bold first-letter:uppercase">
            {formatDay(busiestDay.date)} <span className="text-orange-300">· {busiestDay.screenings}</span>
          </p>
        </Rise>
        <Rise delay={1.2}>
          <p className="text-sm text-white/60">El horario favorito</p>
          <p className="text-xl font-bold">
            Las {topHour.hour} h <span className="text-orange-300">· {fmt(topHour.screenings)} funciones</span>
          </p>
        </Rise>
      </div>
    </Frame>
  )
}

const Directors: Slide = ({ data }) => (
  <Frame glow="#4F46E5" className="pt-24!">
    <Rise>
      <Kicker>Autores que volvieron una y otra vez</Kicker>
      <h2 className="text-3xl font-black tracking-tight mb-5">Directores</h2>
    </Rise>
    <div className="space-y-2.5">
      {data.directors.map((d, i) => (
        <Rise key={d.name} delay={0.2 + i * 0.12}>
          <div className="flex items-start gap-3 rounded-2xl bg-white/[0.07] border border-white/10 p-3">
            {d.photo ? (
              <div
                role="img"
                aria-label={d.name}
                style={{ backgroundImage: `url(${d.photo})`, backgroundSize: '100%', backgroundPosition: '50% 18%' }}
                className="w-14 h-14 rounded-full bg-no-repeat bg-white/10 shrink-0 border-2 border-indigo-400/60"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-white/10 shrink-0 flex items-center justify-center font-black text-indigo-200">
                {d.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-black leading-tight">{d.name}</p>
                <p className="text-xs text-indigo-300 font-bold shrink-0">{d.films.length} films</p>
              </div>
              <div className="flex flex-wrap gap-1 mt-1.5">
                {d.films.map((f) => (
                  <span key={f} className="text-[10px] font-semibold leading-tight rounded-full bg-indigo-400/15 text-indigo-100 px-2 py-0.5">{f}</span>
                ))}
              </div>
            </div>
          </div>
        </Rise>
      ))}
    </div>
  </Frame>
)

function ShareButton({ year }: { year: number }) {
  const [copied, setCopied] = useState(false)
  const onShare = async () => {
    const url = `${window.location.origin}/wrap`
    const text = `wrapcito ${year} 💡 El año en los cines chiquitos de Buenos Aires`
    if (navigator.share) {
      try {
        await navigator.share({ title: `wrapcito ${year}`, text, url })
      } catch {
        // user cancelled
      }
      return
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // clipboard blocked; nothing else to do
    }
  }
  return (
    <button
      onClick={onShare}
      className="w-full flex items-center justify-center gap-2 rounded-full bg-white text-black font-bold py-3 hover:bg-amber-100 transition"
    >
      {copied ? <Check size={18} /> : <Share2 size={18} />}
      {copied ? 'Link copiado' : 'Compartir'}
    </button>
  )
}

const Outro: Slide = ({ data, restart }) => (
  <Frame glow="#D97706" className="justify-center items-center text-center">
    <Rise>
      <div className="text-6xl mb-6">💡</div>
      <h2 className="text-[1.7rem] font-black tracking-tight leading-tight whitespace-nowrap">Sigamos yendo al cine</h2>
    </Rise>
    <Rise delay={0.3}>
      <p className="mt-4 text-white/70">Nos vemos en las salas el año que viene.</p>
    </Rise>
    <Rise delay={0.6} className="mt-10 w-full max-w-64 space-y-3">
      <div data-interactive className="space-y-3">
        <ShareButton year={data.year} />
        <Link
          href="/"
          className="w-full block rounded-full border border-white/30 font-bold py-3 hover:bg-white/10 transition"
        >
          Ver la cartelera
        </Link>
        <button
          onClick={restart}
          className="w-full flex items-center justify-center gap-2 text-sm text-white/60 py-2 hover:text-white transition"
        >
          <RotateCcw size={14} /> Ver de nuevo
        </button>
      </div>
    </Rise>
  </Frame>
)

/** The slide sequence; enrichment slides are skipped when their data is missing. */
export function buildSlides(data: WrapData): Slide[] {
  const slides: (Slide | false)[] = [
    Intro,
    Totals,
    FilmOfYear,
    Top,
    Cinemas,
    data.favorites?.cinemas.length > 0 && Favorites,
    !!data.languages?.length && Languages,
    !!data.countries && Countries,
    !!data.genres?.length && Genres,
    !!data.decades?.decades.length && Decades,
    !!data.classics?.top.length && Classics,
    !!data.adaptations?.top.length && Adaptations,
    !!data.remakes?.length && Remakes,
    !!data.longest?.durationMinutes && Longest,
    Rhythm,
    data.directors.length > 0 && Directors,
    Outro,
  ]
  return slides.filter((s): s is Slide => !!s)
}
