import Link from 'next/link'
import { splitDirectors, directorHref } from '@/lib/directors'

/** Each director as a link to their page, comma-separated. */
export default function DirectorLinks({ director, className = '' }: { director: string | null | undefined; className?: string }) {
  const names = splitDirectors(director)
  if (names.length === 0) return null
  return (
    <>
      {names.map((name, i) => (
        <span key={name}>
          {i > 0 && ', '}
          <Link href={directorHref(name)} className={`hover:underline underline-offset-2 ${className}`}>{name}</Link>
        </span>
      ))}
    </>
  )
}
