'use client'
import { useState, useTransition } from 'react'
import { setSettingAction } from './actions'

interface Setting {
  key: string
  label: string
  value: boolean
  updatedAt: Date | null
}

export default function SettingsPanel({ settings }: { settings: Setting[] }) {
  return (
    <div className="bg-white rounded-xl border border-neutral-200 divide-y divide-neutral-100">
      {settings.map((s) => <Row key={s.key} setting={s} />)}
    </div>
  )
}

function Row({ setting }: { setting: Setting }) {
  const [on, setOn] = useState(setting.value)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function toggle() {
    const next = !on
    setOn(next)
    setError(null)
    startTransition(async () => {
      try {
        await setSettingAction(setting.key, next)
      } catch (e) {
        setOn(!next)
        setError(e instanceof Error ? e.message : 'No se pudo guardar')
      }
    })
  }

  return (
    <div className="flex items-center justify-between gap-4 px-5 py-4">
      <div>
        <p className="text-sm font-medium text-neutral-900">{setting.label}</p>
        <p className="text-xs text-neutral-500">
          {on ? 'Visible' : 'Oculto'}
          {setting.updatedAt && ` · cambiado ${new Date(setting.updatedAt).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })}`}
        </p>
        {error && <p className="text-xs text-red-600 mt-0.5">{error}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={setting.label}
        disabled={pending}
        onClick={toggle}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? 'bg-green-600' : 'bg-neutral-300'}`}
      >
        <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  )
}
