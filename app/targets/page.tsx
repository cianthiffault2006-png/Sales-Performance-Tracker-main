'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '../../lib/supabase'
import { getCurrentUser } from '../../lib/auth'
import { getLanguage, getText, AppLanguage } from '../../lib/i18n'

type Profile = {
  id: string
  role: 'rep' | 'manager' | 'admin'
  team: string
  language: AppLanguage
}

type RepProfile = {
  id: string
  full_name: string
  email: string
  role: 'rep' | 'manager' | 'admin'
  team: string
  is_hidden: boolean
}

type MonthlyTargetRow = {
  rep_id: string
  month_key: string
  target_revenue: number | null
}

type TargetEditorRow = {
  rep_id: string
  full_name: string
  email: string
  role: 'rep' | 'manager' | 'admin'
  team: string
  is_hidden: boolean
  current_target: number
  previous_target: number
  input_value: string
}

function getCurrentMonthKey() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
}

function shiftMonth(monthKey: string, direction: number) {
  const [year, month] = monthKey.split('-').map(Number)
  const date = new Date(year, month - 1 + direction, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function formatMonthLabel(monthKey: string, language: AppLanguage) {
  const [year, month] = monthKey.split('-').map(Number)
  const date = new Date(year, month - 1, 1)

  return date.toLocaleString(language === 'fr' ? 'fr-CA' : 'en-US', {
    month: 'long',
    year: 'numeric',
  })
}

function formatCurrency(value: number | undefined, language: AppLanguage) {
  const formatted = new Intl.NumberFormat(language === 'fr' ? 'fr-CA' : 'en-US', {
    maximumFractionDigits: 0,
  }).format(value ?? 0)

  return language === 'fr' ? `${formatted} $` : `$${formatted}`
}

function sanitizeCurrencyInput(value: string) {
  return value.replace(/[^\d]/g, '')
}

export default function TargetsPage() {
  const router = useRouter()

  const [profile, setProfile] = useState<Profile | null>(null)
  const [language, setLanguage] = useState<AppLanguage>('en')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey())
  const [rows, setRows] = useState<TargetEditorRow[]>([])

  const t = getText(language)

  useEffect(() => {
    const load = async () => {
      setLoading(true)

      const { user } = await getCurrentUser()

      if (!user) {
        router.push('/login')
        return
      }

      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()

      if (profileError || !profileData) {
        setLoading(false)
        return
      }

      const currentProfile = profileData as Profile
      const resolvedLanguage = getLanguage(currentProfile.language)

      setProfile(currentProfile)
      setLanguage(resolvedLanguage)

      if (currentProfile.role === 'rep') {
        setLoading(false)
        return
      }

      let repsQuery = supabase
        .from('profiles')
        .select('id, full_name, email, role, team, is_hidden')
        .neq('role', 'admin')
        .order('full_name', { ascending: true })

      if (currentProfile.role === 'manager') {
        repsQuery = repsQuery.eq('team', currentProfile.team)
      }

      const { data: repsData, error: repsError } = await repsQuery

      if (repsError || !repsData) {
        console.error('Targets reps load error:', repsError)
        alert(`Targets reps load error: ${repsError?.message ?? 'Unknown error'}`)
        setRows([])
        setLoading(false)
        return
      }

      const reps = (repsData as RepProfile[]).filter((rep) => rep.role !== 'admin')

      if (reps.length === 0) {
        setRows([])
        setLoading(false)
        return
      }

      const repIds = reps.map((rep) => rep.id)
      const previousMonthKey = shiftMonth(monthKey, -1)

      const { data: currentTargetsData, error: currentTargetsError } = await supabase
        .from('monthly_targets')
        .select('rep_id, month_key, target_revenue')
        .eq('month_key', monthKey)
        .in('rep_id', repIds)

      if (currentTargetsError) {
        console.error('Current targets load error:', currentTargetsError)
        alert(`Current targets load error: ${currentTargetsError.message}`)
      }

      const { data: previousTargetsData, error: previousTargetsError } = await supabase
        .from('monthly_targets')
        .select('rep_id, month_key, target_revenue')
        .eq('month_key', previousMonthKey)
        .in('rep_id', repIds)

      if (previousTargetsError) {
        console.error('Previous targets load error:', previousTargetsError)
        alert(`Previous targets load error: ${previousTargetsError.message}`)
      }

      const currentTargets = (currentTargetsData ?? []) as MonthlyTargetRow[]
      const previousTargets = (previousTargetsData ?? []) as MonthlyTargetRow[]

      const currentTargetMap = new Map<string, number>()
      for (const row of currentTargets) {
        currentTargetMap.set(row.rep_id, Number(row.target_revenue || 0))
      }

      const previousTargetMap = new Map<string, number>()
      for (const row of previousTargets) {
        previousTargetMap.set(row.rep_id, Number(row.target_revenue || 0))
      }

      const nextRows: TargetEditorRow[] = reps.map((rep) => {
        const currentTarget = currentTargetMap.get(rep.id) ?? 0
        const previousTarget = previousTargetMap.get(rep.id) ?? 0
        const defaultValue = currentTarget > 0 ? currentTarget : previousTarget

        return {
          rep_id: rep.id,
          full_name: rep.full_name,
          email: rep.email,
          role: rep.role,
          team: rep.team,
          is_hidden: rep.is_hidden ?? false,
          current_target: currentTarget,
          previous_target: previousTarget,
          input_value: defaultValue > 0 ? String(defaultValue) : '',
        }
      })

      setRows(nextRows)
      setLoading(false)
    }

    load()
  }, [router, monthKey])

  const previousMonthLabel = useMemo(
    () => formatMonthLabel(shiftMonth(monthKey, -1), language),
    [monthKey, language]
  )

  const handleInputChange = (repId: string, value: string) => {
    const sanitized = sanitizeCurrencyInput(value)

    setRows((current) =>
      current.map((row) =>
        row.rep_id === repId
          ? {
              ...row,
              input_value: sanitized,
            }
          : row
      )
    )
  }

  const handleToggleHidden = async (repId: string, currentlyHidden: boolean) => {
    const next = !currentlyHidden
    const confirmMsg = next
      ? (language === 'fr' ? 'Masquer ce représentant du classement ?' : 'Hide this rep from the leaderboard?')
      : (language === 'fr' ? 'Rendre ce représentant visible sur le classement ?' : 'Show this rep on the leaderboard again?')
    if (!window.confirm(confirmMsg)) return

    const { error } = await supabase
      .from('profiles')
      .update({ is_hidden: next })
      .eq('id', repId)

    if (error) {
      alert(`Error: ${error.message}`)
      return
    }

    setRows(current =>
      current.map(row => row.rep_id === repId ? { ...row, is_hidden: next } : row)
    )
  }

  const handleSave = async () => {
    if (!profile || profile.role === 'rep') return

    setSaving(true)

    const payload = rows.map((row) => ({
      rep_id: row.rep_id,
      month_key: monthKey,
      target_revenue: Number(row.input_value || 0),
    }))

    const { error } = await supabase
      .from('monthly_targets')
      .upsert(payload, {
        onConflict: 'rep_id,month_key',
      })

    setSaving(false)

    if (error) {
      console.error('Targets save error:', error)
      alert(`Targets save error: ${error.message}`)
      return
    }

    setRows((current) =>
      current.map((row) => ({
        ...row,
        current_target: Number(row.input_value || 0),
      }))
    )
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-gray-50 text-black">
        <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-6xl md:px-6 md:py-8">
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-600">
            {t.common.loading}
          </div>
        </div>
      </main>
    )
  }

  if (profile?.role === 'rep') {
    return (
      <main className="min-h-screen bg-gray-50 text-black">
        <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-6xl md:px-6 md:py-8">
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-700">
            {t.targets.repsCannotEdit}
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gray-50 text-black">
      <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-6xl md:px-6 md:py-8">
        <div className="sticky top-0 z-20 -mx-4 mb-4 border-b border-gray-200 bg-gray-50/95 px-4 pb-4 pt-2 backdrop-blur md:static md:mx-0 md:mb-8 md:border-none md:bg-transparent md:px-0 md:pb-0 md:pt-0">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <h1 className="text-2xl font-bold md:text-3xl">{t.targets.title}</h1>
              <p className="mt-1 text-sm text-gray-600">{t.targets.subtitle}</p>
            </div>

            <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:justify-end">
              <Link
                href="/"
                className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                {t.common.dashboard}
              </Link>

              <Link
                href="/settings"
                className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                {t.common.settings}
              </Link>

              <button
                onClick={handleSave}
                disabled={saving}
                className="col-span-2 flex h-11 items-center justify-center rounded-xl bg-black px-4 text-sm font-medium text-white md:col-span-1"
              >
                {saving ? t.targets.loading : t.common.save}
              </button>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 md:justify-center">
            <button
              onClick={() => setMonthKey(shiftMonth(monthKey, -1))}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-300 bg-white text-base font-medium"
            >
              ←
            </button>

            <div className="flex-1 text-center text-base font-semibold md:max-w-xs md:flex-none md:text-lg">
              {formatMonthLabel(monthKey, language)}
            </div>

            <button
              onClick={() => setMonthKey(shiftMonth(monthKey, 1))}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-300 bg-white text-base font-medium"
            >
              →
            </button>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-700">
            {t.dashboard.noData} {formatMonthLabel(monthKey, language)}.
          </div>
        ) : (
          <>
            <div className="space-y-4 md:hidden">
              {rows.map((row) => {
                const showCarriedFrom = row.current_target <= 0 && row.previous_target > 0

                return (
                  <div
                    key={row.rep_id}
                    className="rounded-2xl border bg-white p-4 shadow-sm"
                  >
                    <div className="mb-4">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-lg font-semibold">{row.full_name}</h2>
                        <button
                          onClick={() => handleToggleHidden(row.rep_id, row.is_hidden)}
                          className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium ${
                            row.is_hidden
                              ? 'border-gray-300 bg-gray-100 text-gray-500'
                              : 'border-gray-200 bg-white text-gray-400'
                          }`}
                        >
                          {row.is_hidden ? (language === 'fr' ? '👁 Afficher' : '👁 Show') : (language === 'fr' ? '🙈 Masquer' : '🙈 Hide')}
                        </button>
                      </div>
                      <p className="mt-1 text-sm text-gray-500">
                        {t.common.team} {row.team}
                        {row.is_hidden && <span className="ml-2 text-xs text-gray-400">({language === 'fr' ? 'masqué' : 'hidden'})</span>}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-gray-50 p-3">
                        <p className="text-[11px] uppercase tracking-wide text-gray-500">
                          {t.targets.current}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-black">
                          {formatCurrency(row.current_target, language)}
                        </p>
                      </div>

                      <div className="rounded-xl bg-gray-50 p-3">
                        <p className="text-[11px] uppercase tracking-wide text-gray-500">
                          {t.common.target}
                        </p>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={row.input_value}
                          onChange={(e) => handleInputChange(row.rep_id, e.target.value)}
                          className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-black outline-none"
                        />
                      </div>
                    </div>

                    {showCarriedFrom && (
                      <p className="mt-3 text-xs text-gray-500">
                        {t.targets.carriedFrom.replace('{{month}}', previousMonthLabel)}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="hidden overflow-hidden rounded-2xl border bg-white shadow-sm md:block">
              <div className="grid grid-cols-[1.5fr_1fr_1fr_1fr_auto] gap-4 border-b bg-gray-50 p-4 text-sm font-semibold text-gray-600">
                <div>{t.leaderboard.name}</div>
                <div>{t.common.team}</div>
                <div>{t.targets.current}</div>
                <div>{t.common.target}</div>
                <div>{language === 'fr' ? 'Visibilité' : 'Visibility'}</div>
              </div>

              {rows.map((row) => {
                const showCarriedFrom = row.current_target <= 0 && row.previous_target > 0

                return (
                  <div
                    key={row.rep_id}
                    className={`grid grid-cols-[1.5fr_1fr_1fr_1fr_auto] items-center gap-4 border-b p-4 ${row.is_hidden ? 'opacity-50' : ''}`}
                  >
                    <div>
                      <div className="font-medium">{row.full_name}</div>
                      {showCarriedFrom && (
                        <div className="mt-1 text-xs text-gray-500">
                          {t.targets.carriedFrom.replace('{{month}}', previousMonthLabel)}
                        </div>
                      )}
                    </div>

                    <div>{row.team}</div>

                    <div>{formatCurrency(row.current_target, language)}</div>

                    <div>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={row.input_value}
                        onChange={(e) => handleInputChange(row.rep_id, e.target.value)}
                        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-black outline-none"
                      />
                    </div>

                    <div>
                      <button
                        onClick={() => handleToggleHidden(row.rep_id, row.is_hidden)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                          row.is_hidden
                            ? 'border-gray-300 bg-gray-100 text-gray-500'
                            : 'border-gray-200 bg-white text-gray-400'
                        }`}
                      >
                        {row.is_hidden ? (language === 'fr' ? '👁 Afficher' : '👁 Show') : (language === 'fr' ? '🙈 Masquer' : '🙈 Hide')}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </main>
  )
}