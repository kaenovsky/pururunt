'use server'
import { revalidatePath } from 'next/cache'
import { requireAuth } from '@/lib/require-auth'
import { setSetting, SETTINGS, type SettingKey } from '@/lib/settings'

export async function setSettingAction(key: string, value: boolean) {
  await requireAuth()
  if (!(key in SETTINGS)) throw new Error('Ajuste desconocido')
  await setSetting(key as SettingKey, value)
  revalidatePath('/')
  revalidatePath('/admin')
}
