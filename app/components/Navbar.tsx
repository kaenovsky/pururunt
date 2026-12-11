import Link from 'next/link'
import Logo from './Logo'
import WrapBanner from './WrapBanner'
import { getSetting } from '@/lib/settings'

export default async function Navbar() {
  const showWrapBanner = await getSetting('wrap_banner')
  return (
    <>
      {showWrapBanner && <WrapBanner />}
      <nav className="sticky top-0 z-50 border-b bg-zinc-950 backdrop-blur-md transition-all">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/" className="block group outline-none cursor-pointer">
            <Logo className="text-3xl text-zinc-50 hover:text-orange-200 transition-colors" />
          </Link>
          <div className="flex items-center gap-5">
            <Link href="/films" className="text-sm font-medium text-zinc-300 hover:text-orange-200 transition-colors">
              Archivo
            </Link>
            <Link href="/directores" className="text-sm font-medium text-zinc-300 hover:text-orange-200 transition-colors">
              Directores
            </Link>
          </div>
        </div>
      </nav>
    </>
  )
}
