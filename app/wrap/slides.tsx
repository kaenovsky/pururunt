'use client'

import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import Link from 'next/link'
import { animate, motion } from 'framer-motion'
import { Check, RotateCcw, Share2 } from 'lucide-react'
import type { WrapCount, WrapData, WrapFilm } from '@/lib/wrap/types'

export interface SlideProps {
  data: WrapData
  paused: boolean
  reduceMotion: boolean
  restart: () => void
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

const Intro: Slide = ({ data }) => (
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
    <Rise delay={0.15}>
      <p className="font-logo text-5xl text-amber-200">foquito</p>
    </Rise>
    <Rise delay={0.3}>
      <h1 className="text-8xl font-black tracking-tighter leading-none mt-2">{data.year}</h1>
      <p className="text-2xl font-black uppercase tracking-tight mt-1">envuelto</p>
    </Rise>
    <Rise delay={0.6}>
      <p className="mt-8 text-white/70 max-w-64 mx-auto">El año en los cines chiquitos de Buenos Aires, en unas pocas pantallas.</p>
    </Rise>
    <Rise delay={1} className="absolute bottom-10 inset-x-0">
      <p className="text-xs text-white/40">Tocá para avanzar · mantené para pausar</p>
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

const Minutes: Slide = ({ data, reduceMotion }) => {
  const hours = Math.round(data.totals.minutes / 60)
  const days = Math.round(data.totals.minutes / 60 / 24)
  return (
    <Frame glow="#0891B2" className="justify-center">
      <Rise>
        <Kicker>Si las veías todas, una atrás de otra</Kicker>
      </Rise>
      <Rise delay={0.15}>
        <p className="text-7xl font-black tracking-tighter leading-none">
          <CountUp value={data.totals.minutes} reduceMotion={reduceMotion} duration={2} />
        </p>
        <p className="text-2xl font-bold mt-1">minutos de cine</p>
      </Rise>
      <Rise delay={0.8} className="mt-10 space-y-2 text-xl">
        <p>
          o <span className="font-black text-cyan-300">{fmt(hours)} horas</span>,
        </p>
        <p>
          o <span className="font-black text-cyan-300">{fmt(days)} días</span> seguidos sin salir de la sala.
        </p>
      </Rise>
    </Frame>
  )
}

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
            <motion.img
              src={film.directorPhoto}
              alt={film.director ?? ''}
              draggable={false}
              className="absolute -bottom-6 -right-10 w-24 h-24 rounded-full object-cover object-top border-4 border-zinc-950 shadow-2xl"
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
            {inAll ? ', en los ' : ', en '}
            <span className="font-black">{inAll ? `${film.cinemas.length} cines` : film.cinemas.join(' y ')}</span>
          </p>
        </Rise>
      </div>
    </div>
  )
}

const Top: Slide = ({ data }) => {
  const max = data.top[0]?.screenings ?? 1
  return (
    <Frame glow="#DC2626">
      <Rise>
        <Kicker>Las que más se proyectaron</Kicker>
        <h2 className="text-4xl font-black tracking-tight mb-6">Top {data.top.length}</h2>
      </Rise>
      <ol className="space-y-3">
        {data.top.map((film, i) => (
          <Rise key={film.id} delay={0.2 + i * 0.12}>
            <li className="flex items-center gap-3">
              <span className="w-6 text-2xl font-black text-white/40 tabular-nums">{i + 1}</span>
              <Poster film={film} className="w-11 aspect-2/3 shrink-0 text-[6px]! p-0.5!" />
              <div className="flex-1 min-w-0">
                <p className="font-bold text-sm leading-tight truncate">{film.title}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <motion.div
                    className="h-1.5 rounded-full bg-red-400"
                    initial={{ width: 0 }}
                    animate={{ width: `${(film.screenings / max) * 75}%` }}
                    transition={{ delay: 0.4 + i * 0.12, duration: 0.8, ease: 'easeOut' }}
                  />
                  <span className="text-xs text-white/60 tabular-nums">{fmt(film.screenings)}</span>
                </div>
              </div>
            </li>
          </Rise>
        ))}
      </ol>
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
        <h2 className="text-3xl font-black tracking-tight leading-tight mb-8">
          {most.name} dio más funciones.
          {varied.name !== most.name && <span className="text-emerald-300"> {varied.name}, más variedad.</span>}
        </h2>
      </Rise>
      <div className="space-y-6">
        {data.cinemas.map((c, i) => (
          <Rise key={c.name} delay={0.3 + i * 0.15}>
            <p className="font-bold">{c.name}</p>
            <div className="mt-2 flex items-center gap-2">
              <motion.div
                className="h-3 rounded-sm bg-emerald-400"
                initial={{ width: 0 }}
                animate={{ width: `${(c.screenings / max) * 70}%` }}
                transition={{ delay: 0.5 + i * 0.15, duration: 0.9, ease: 'easeOut' }}
              />
              <span className="text-sm tabular-nums">{fmt(c.screenings)}</span>
            </div>
            <p className="text-sm text-white/60 mt-1">{fmt(c.films)} títulos distintos</p>
          </Rise>
        ))}
      </div>
    </Frame>
  )
}

/** "AR" → 🇦🇷 (regional indicator letters). Historical codes (SU, YU…) have no flag. */
function flag(code?: string) {
  if (!code || !/^[A-Z]{2}$/.test(code) || ['SU', 'XC', 'YU', 'XG', 'DD'].includes(code)) return ''
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
}

function rankingSlide(kicker: string, title: string, glow: string, bar: string, pick: (d: WrapData) => WrapCount[] | null): Slide {
  const RankingSlide: Slide = ({ data }) => {
    const items = pick(data) ?? []
    const max = items[0]?.count ?? 1
    return (
      <Frame glow={glow}>
        <Rise>
          <Kicker>{kicker}</Kicker>
          <h2 className="text-4xl font-black tracking-tight mb-8">{title}</h2>
        </Rise>
        <div className="space-y-5">
          {items.map((it, i) => (
            <Rise key={it.name} delay={0.2 + i * 0.12}>
              <div className="flex items-baseline justify-between">
                <p className="font-bold text-lg">{flag(it.code) && <span className="mr-2">{flag(it.code)}</span>}{it.name}</p>
                <p className="text-sm text-white/60 tabular-nums">{fmt(it.count)} pelis</p>
              </div>
              <motion.div
                className="mt-1.5 h-2 rounded-full"
                style={{ background: bar }}
                initial={{ width: 0 }}
                animate={{ width: `${(it.count / max) * 100}%` }}
                transition={{ delay: 0.4 + i * 0.12, duration: 0.8, ease: 'easeOut' }}
              />
            </Rise>
          ))}
        </div>
      </Frame>
    )
  }
  return RankingSlide
}

const Languages = rankingSlide('Lo que más se escuchó', 'Idiomas', '#DB2777', '#F9A8D4', (d) => d.languages)
const Countries = rankingSlide('De dónde vinieron', 'Países', '#2563EB', '#93C5FD', (d) => d.countries)
const Genres = rankingSlide('Lo que más se vio', 'Géneros', '#CA8A04', '#FDE68A', (d) => d.genres)

const Decades: Slide = ({ data }) => {
  const dec = data.decades!
  const max = Math.max(...dec.decades.map((d) => d.count))
  const olderTotal = dec.decades.reduce((a, d) => a + d.count, 0)
  return (
    <Frame glow="#9333EA">
      <Rise>
        <Kicker>Cine de todas las épocas</Kicker>
        <h2 className="text-3xl font-black tracking-tight leading-tight mb-2">
          {fmt(olderTotal)} pelis de otras décadas
        </h2>
        <p className="text-white/60 mb-6">
          además de {fmt(dec.currentDecade.count)} de los {dec.currentDecade.name.replace(/s$/, '')}s
        </p>
      </Rise>
      <div className="flex items-end gap-2 h-44">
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
      <Rise delay={1} className="mt-8 flex items-center gap-4">
        <Poster film={dec.oldest} className="w-16 aspect-2/3 shrink-0" />
        <p className="text-sm text-white/70">
          La más veterana: <span className="font-bold text-white">{dec.oldest.title}</span>, de{' '}
          <span className="font-black text-purple-300">{dec.oldest.year}</span>.
        </p>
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
          {fmt(cl.total)} clásicos volvieron a la sala
        </h2>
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
          <span className="capitalize text-orange-300">{MONTHS[peak]}</span> fue el mes más intenso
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
  <Frame glow="#4F46E5">
    <Rise>
      <Kicker>Autores que volvieron una y otra vez</Kicker>
      <h2 className="text-4xl font-black tracking-tight mb-8">Directores</h2>
    </Rise>
    <div className="space-y-5">
      {data.directors.map((d, i) => (
        <Rise key={d.name} delay={0.2 + i * 0.12}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-black text-lg leading-tight">{d.name}</p>
            <p className="text-sm text-indigo-300 font-bold shrink-0">{d.films.length} pelis</p>
          </div>
          <p className="text-xs text-white/50 mt-0.5 line-clamp-1">{d.films.join(' · ')}</p>
        </Rise>
      ))}
    </div>
  </Frame>
)

function ShareButton({ year }: { year: number }) {
  const [copied, setCopied] = useState(false)
  const onShare = async () => {
    const url = `${window.location.origin}/wrap`
    const text = `foquito ${year} envuelto 🌯 El año en los cines chiquitos de Buenos Aires`
    if (navigator.share) {
      try {
        await navigator.share({ title: `foquito ${year}`, text, url })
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
      <div className="text-6xl mb-6">🌯</div>
      <h2 className="text-4xl font-black tracking-tight leading-tight">
        Gracias por ir al cine en {data.year}
      </h2>
    </Rise>
    <Rise delay={0.3}>
      <p className="mt-4 text-white/70">Nos vemos en la sala en {data.year + 1}.</p>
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
    Minutes,
    FilmOfYear,
    Top,
    Cinemas,
    !!data.languages?.length && Languages,
    !!data.countries?.length && Countries,
    !!data.genres?.length && Genres,
    !!data.decades?.decades.length && Decades,
    !!data.classics?.top.length && Classics,
    !!data.longest?.durationMinutes && Longest,
    Rhythm,
    data.directors.length > 0 && Directors,
    Outro,
  ]
  return slides.filter((s): s is Slide => !!s)
}
