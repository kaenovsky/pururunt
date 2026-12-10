import { getCinemas, getMovies } from '@/lib/db'
import NewScreeningsForm from './NewScreeningsForm'

export default async function NewScreeningPage({ searchParams }: { searchParams: Promise<{ film?: string }> }) {
  const [{ film }, cinemas, movies] = await Promise.all([searchParams, getCinemas(), getMovies()])

  return (
    <div>
      <h1 className="text-2xl font-bold text-neutral-900 mb-8">Agregar funciones</h1>
      <NewScreeningsForm
        cinemas={cinemas}
        movies={movies.map((m) => ({ id: m.id, title: m.title }))}
        initialMovieId={Number(film) || undefined}
      />
    </div>
  )
}
