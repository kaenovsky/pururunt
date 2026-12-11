/** Placeholder for the cartelera while a page loads: hero, day tabs and the poster grid. */
export default function SkeletonGrid() {
  return (
    <div aria-busy="true" aria-label="Cargando">
      <div className="h-72 md:h-96 bg-neutral-900 animate-pulse" />
      <div className="max-w-7xl mx-auto px-4 pt-6 animate-pulse">
        <div className="flex gap-2 mb-8">
          {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-8 w-16 bg-neutral-100 rounded-full" />)}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-10">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i}>
              <div className="aspect-2/3 bg-neutral-100 rounded-sm" />
              <div className="mt-3 h-3 w-3/4 bg-neutral-100 rounded" />
              <div className="mt-2 h-3 w-1/2 bg-neutral-100 rounded" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
