// Shared (client + server) labels for the issues a bulk run can flag.
export const ISSUE_LABELS = {
  no_screenings: 'Sin funciones',
  no_tmdb: 'Sin TMDB',
  wrong_tmdb: 'TMDB dudoso',
  tmdb_not_found: 'TMDB no encontrado',
  duplicate_tmdb: 'TMDB duplicado',
  dirty_title: 'Título sucio',
  fragile_poster: 'Póster externo',
  no_poster: 'Sin póster',
  not_spanish: 'Sin sinopsis en español',
} as const
export type IssueCode = keyof typeof ISSUE_LABELS
