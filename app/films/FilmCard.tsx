'use client'
import { useState } from 'react'
import dynamic from 'next/dynamic'
import type { ArchivedMovie } from '@/lib/types'
import Poster from '@/app/components/Poster'

const FilmDetailModal = dynamic(() => import('./FilmDetailModal'), { ssr: false })

export default function FilmCard({ film }: { film: ArchivedMovie }) {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const sub = [film.director?.split(',')[0], film.year].filter(Boolean).join(' · ')

  return (
    <>
      <button type="button" onClick={() => setIsModalOpen(true)} className="group text-left w-full">
        <div className="relative aspect-2/3 rounded-sm overflow-hidden bg-neutral-100 shadow-sm group-hover:shadow-lg transition-shadow">
          <Poster
            src={film.poster}
            alt={film.title}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
          {film.upcoming > 0 && (
            <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-sm text-[10px] font-bold uppercase tracking-wider bg-amber-300 text-black shadow-sm">
              En cartelera
            </span>
          )}
        </div>
        <p className="mt-2 text-sm font-medium text-neutral-800 truncate group-hover:text-black">{film.title}</p>
        {sub && <p className="text-xs text-neutral-500 truncate">{sub}</p>}
      </button>

      <FilmDetailModal film={film} isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </>
  )
}
