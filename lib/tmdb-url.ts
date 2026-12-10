/** Public TMDB page. Movie and TV ids are separate namespaces on TMDB. */
export function tmdbUrl(tmdbId: number | string, series?: boolean | null): string {
  return `https://www.themoviedb.org/${series ? 'tv' : 'movie'}/${tmdbId}`
}
