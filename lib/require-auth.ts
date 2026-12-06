import { auth } from '@/auth'

/** True only for a session that belongs to the admin (not just "some session object exists"). */
export function isAdminSession(session: { user?: { email?: string | null } | null } | null | undefined): boolean {
  const adminEmail = process.env.ADMIN_EMAIL
  return !!adminEmail && session?.user?.email === adminEmail
}

/** First line of every server action: they are public HTTP endpoints, the proxy alone isn't enough. */
export async function requireAuth() {
  const session = await auth()
  if (!isAdminSession(session)) throw new Error('Unauthorized')
}
