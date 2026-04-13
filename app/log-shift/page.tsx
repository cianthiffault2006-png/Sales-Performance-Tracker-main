'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '../../lib/supabase'
import { getCurrentUser } from '../../lib/auth'
import { AppLanguage, getLanguage, getText } from '../../lib/i18n'

type Profile = {
  id: string
  role: 'rep' | 'manager' | 'admin'
  team: string
  language: AppLanguage
}

type RepOption = {
  id: string
  full_name: string
  team: string
}

function getTodayDateLocal() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export default function LogShiftPage() {
  const router = useRouter()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [language, setLanguage] = useState<AppLanguage>('en')
  const [reps, setReps] = useState<RepOption[]>([])
  const [selectedRepId, setSelectedRepId] = useState('')
  const [logDate, setLogDate] = useState(getTodayDateLocal())
  const [closesCount, setClosesCount] = useState('')
  const [revenueValue, setRevenueValue] = useState('')
  const [hoursWorked, setHoursWorked] = useState('')
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState<'success' | 'error' | ''>('')
  const [loadingUser, setLoadingUser] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  const t = getText(language)

  useEffect(() => {
    const loadUser = async () => {
      const { user } = await getCurrentUser()

      if (!user) {
        router.push('/login')
        return
      }

      const { data: profileData } = await supabase
        .from('profiles')
        .select('id, role, team, language')
        .eq('id', user.id)
        .single()

      if (!profileData) {
        setLoadingUser(false)
        return
      }

      const currentProfile = profileData as Profile
      setProfile(currentProfile)
      setLanguage(getLanguage(currentProfile.language))

      if (currentProfile.role === 'rep') {
        // Reps always log for themselves
        setSelectedRepId(user.id)
        setLoadingUser(false)
        return
      }

      // Admins and managers get a rep picker
      let repsQuery = supabase
        .from('profiles')
        .select('id, full_name, team')
        .neq('role', 'admin')
        .order('full_name', { ascending: true })

      if (currentProfile.role === 'manager') {
        repsQuery = repsQuery.eq('team', currentProfile.team)
      }

      const { data: repsData } = await repsQuery
      const repList = (repsData ?? []) as RepOption[]
      setReps(repList)

      // Default to first rep in list
      if (repList.length > 0) {
        setSelectedRepId(repList[0].id)
      }

      setLoadingUser(false)
    }

    loadUser()
  }, [router])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage('')
    setMessageType('')

    if (!logDate || !closesCount || !revenueValue || !hoursWorked || !selectedRepId) {
      setMessage(t.logShift.fillAll)
      setMessageType('error')
      return
    }

    setSubmitting(true)

    const { error } = await supabase.from('sales_logs').insert([
      {
        rep_id: selectedRepId,
        log_date: logDate,
        closes_count: Number(closesCount),
        revenue_value: Number(revenueValue),
        hours_worked: Number(hoursWorked),
      },
    ])

    if (error) {
      setMessage(`Error: ${error.message}`)
      setMessageType('error')
    } else {
      setMessage(t.logShift.success)
      setMessageType('success')
      setLogDate(getTodayDateLocal())
      setClosesCount('')
      setRevenueValue('')
      setHoursWorked('')
      // Reset rep selector to first option for admin/manager
      if (profile?.role !== 'rep' && reps.length > 0) {
        setSelectedRepId(reps[0].id)
      }
    }

    setSubmitting(false)
  }

  if (loadingUser) {
    return (
      <main className="min-h-screen bg-gray-50 text-black">
        <div className="mx-auto w-full max-w-md px-4 py-6">
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-600">
            {t.common.loading}
          </div>
        </div>
      </main>
    )
  }

  const isElevated = profile?.role === 'admin' || profile?.role === 'manager'

  return (
    <main className="min-h-screen bg-gray-50 text-black">
      <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-2xl md:px-6 md:py-8">
        <div className="sticky top-14 z-20 -mx-4 mb-4 border-b border-gray-200 bg-gray-50/95 px-4 pb-4 pt-2 backdrop-blur md:static md:mx-0 md:border-none md:bg-transparent md:px-0 md:pb-0 md:pt-0">
          <div className="flex flex-col gap-4 md:mb-8 md:flex-row md:items-center md:justify-between">
            <div>
              <h1 className="text-2xl font-bold md:text-3xl">{t.logShift.title}</h1>
              <p className="mt-1 text-sm text-gray-600">{t.logShift.subtitle}</p>
            </div>

            <div className="grid grid-cols-2 gap-2 md:flex">
              <Link href="/" className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium">
                {t.common.dashboard}
              </Link>
              <Link href="/settings" className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium">
                {t.common.settings}
              </Link>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="rounded-2xl border bg-white p-4 shadow-sm md:p-6">
          <div className="grid gap-4">

            {isElevated && (
              <div>
                <label className="mb-2 block text-sm font-medium">
                  {language === 'fr' ? 'Représentant' : 'Rep'}
                </label>
                <select
                  value={selectedRepId}
                  onChange={(e) => setSelectedRepId(e.target.value)}
                  className="h-12 w-full rounded-xl border border-gray-300 bg-white px-4 text-base outline-none"
                  required
                >
                  {reps.length === 0 && (
                    <option value="">{language === 'fr' ? 'Aucun représentant trouvé' : 'No reps found'}</option>
                  )}
                  {reps.map((rep) => (
                    <option key={rep.id} value={rep.id}>
                      {rep.full_name} — {rep.team}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-2 block text-sm font-medium">{t.logShift.date}</label>
              <input
                type="date"
                value={logDate}
                onChange={(e) => setLogDate(e.target.value)}
                className="h-12 w-full rounded-xl border border-gray-300 bg-white px-4 text-base outline-none"
                required
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">{t.logShift.numberClosed}</label>
              <input
                type="number"
                inputMode="numeric"
                value={closesCount}
                onChange={(e) => setClosesCount(e.target.value)}
                className="h-12 w-full rounded-xl border border-gray-300 bg-white px-4 text-base outline-none"
                placeholder="0"
                required
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">{t.logShift.totalRevenue}</label>
              <input
                type="number"
                inputMode="decimal"
                value={revenueValue}
                onChange={(e) => setRevenueValue(e.target.value)}
                className="h-12 w-full rounded-xl border border-gray-300 bg-white px-4 text-base outline-none"
                placeholder="0"
                required
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">{t.logShift.hoursWorked}</label>
              <input
                type="number"
                inputMode="decimal"
                value={hoursWorked}
                onChange={(e) => setHoursWorked(e.target.value)}
                className="h-12 w-full rounded-xl border border-gray-300 bg-white px-4 text-base outline-none"
                placeholder="0"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex h-12 items-center justify-center rounded-xl bg-[#C8102E] px-4 text-base font-semibold text-white disabled:opacity-60"
            >
              {submitting ? t.logShift.saving : t.logShift.saveShift}
            </button>

            {message && (
              <div
                className={`rounded-xl border p-3 text-sm ${
                  messageType === 'success'
                    ? 'border-green-200 bg-green-50 text-green-700'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {message}
              </div>
            )}
          </div>
        </form>
      </div>
    </main>
  )
}
