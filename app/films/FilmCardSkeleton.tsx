/** Same footprint as FilmCard (poster + one line of title), so the grid doesn't jump when films arrive. */
export default function FilmCardSkeleton() {
  return (
    <div aria-hidden>
      <div className="aspect-2/3 rounded-sm bg-neutral-100 animate-pulse" />
      <div className="mt-2 h-5 flex items-center">
        <div className="h-3.5 w-3/4 rounded bg-neutral-100 animate-pulse" />
      </div>
    </div>
  )
}
