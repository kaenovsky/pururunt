import 'server-only'
// Site switches stored in site_settings, editable from /admin.

import { db } from '@/lib/db'
import { siteSettings } from '@/lib/schema'
import { eq, inArray } from 'drizzle-orm'

export const SETTINGS = {
  wrap_banner: { label: 'Banner del wrap en la home', default: true },
} as const
export type SettingKey = keyof typeof SETTINGS

/** Reads a switch; falls back to its default if unset or if the table isn't there yet. */
export async function getSetting(key: SettingKey): Promise<boolean> {
  try {
    const [row] = await db.select().from(siteSettings).where(eq(siteSettings.key, key))
    return row ? row.value === true : SETTINGS[key].default
  } catch {
    return SETTINGS[key].default
  }
}

export async function getAllSettings() {
  const keys = Object.keys(SETTINGS) as SettingKey[]
  const rows = await db.select().from(siteSettings).where(inArray(siteSettings.key, keys))
  return keys.map((key) => {
    const row = rows.find((r) => r.key === key)
    return { key, label: SETTINGS[key].label, value: row ? row.value === true : SETTINGS[key].default, updatedAt: row?.updatedAt ?? null }
  })
}

export async function setSetting(key: SettingKey, value: boolean) {
  await db.insert(siteSettings).values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt: new Date() } })
}
