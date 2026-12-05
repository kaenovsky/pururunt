export const STATUS_LABELS: Record<string, [string, string]> = {
  running: ['Procesando', 'bg-blue-100 text-blue-800'],
  reviewing: ['Para revisar', 'bg-amber-100 text-amber-800'],
  applied: ['Aplicada', 'bg-green-100 text-green-800'],
  reverted: ['Deshecha', 'bg-neutral-200 text-neutral-600'],
  cancelled: ['Cancelada', 'bg-neutral-200 text-neutral-600'],
}
