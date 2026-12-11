'use client'
// Web Share where available (mobile share sheet), copying the link otherwise.

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed'

export async function shareLink(data: { title: string; text?: string; url: string }): Promise<ShareOutcome> {
  if (typeof navigator !== 'undefined' && navigator.share && (!navigator.canShare || navigator.canShare(data))) {
    try {
      await navigator.share(data)
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  try {
    await navigator.clipboard.writeText(data.text ? `${data.text} ${data.url}` : data.url)
    return 'copied'
  } catch {
    return 'failed'
  }
}

/** Absolute URL for a site path, from the browser's origin. */
export const absoluteUrl = (path: string) => `${window.location.origin}${path}`
