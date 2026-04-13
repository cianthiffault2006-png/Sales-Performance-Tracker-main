'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '../lib/supabase'
import { getCurrentUser, signOut } from '../lib/auth'
import { getLanguage, getText, interpolate, AppLanguage } from '../lib/i18n'

type Profile = {
  id: string
  full_name: string
  email: string
  role: 'rep' | 'manager' | 'admin'
  team: 'MTL' | 'QC' | 'Gatineau'
  language: AppLanguage | string | null
}

type MonthlyTargetRow = {
  rep_id: string
  month_key: string
  target_revenue: number | null
}

type SalesLogRow = {
  rep_id: string
  log_date: string
  revenue_value: number | null
  is_deleted: boolean | null
}

type DashboardRow = {
  rep_id: string
  full_name: string
  email: string
  role: 'rep' | 'manager' | 'admin'
  team: string
  month_key: string
  target_revenue: number
  current_revenue: number
  remaining_revenue: number
  days_remaining_in_month: number
  required_per_day_to_stay_green: number
  team_average_revenue: number
  team_rank: number
  global_rank: number
  progress_percent: number
}

function getCurrentMonthKey() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
}

function getMonthDateRange(monthKey: string) {
  const [year, month] = monthKey.split('-').map(Number)
  const start = new Date(year, month - 1, 1)
  const end = new Date(year, month, 1)

  const startString = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(
    start.getDate()
  ).padStart(2, '0')}`

  const endString = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(
    end.getDate()
  ).padStart(2, '0')}`

  return { startString, endString }
}

function formatMonthLabel(monthKey: string, language: AppLanguage) {
  const [year, month] = monthKey.split('-').map(Number)
  const date = new Date(year, month - 1, 1)

  return date.toLocaleString(language === 'fr' ? 'fr-CA' : 'en-US', {
    month: 'long',
    year: 'numeric',
  })
}

function shiftMonth(monthKey: string, direction: number) {
  const [year, month] = monthKey.split('-').map(Number)
  const date = new Date(year, month - 1 + direction, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function getDaysInMonth(monthKey: string) {
  const [year, month] = monthKey.split('-').map(Number)
  return new Date(year, month, 0).getDate()
}

function getCurrentDayOfMonth() {
  return new Date().getDate()
}

function getDaysRemainingInMonth(monthKey: string) {
  const daysInMonth = getDaysInMonth(monthKey)

  if (monthKey !== getCurrentMonthKey()) {
    return 0
  }

  return Math.max(daysInMonth - getCurrentDayOfMonth(), 0)
}

function formatCurrency(value: number | undefined, language: AppLanguage) {
  const formatted = new Intl.NumberFormat(language === 'fr' ? 'fr-CA' : 'en-US', {
    maximumFractionDigits: 0,
  }).format(value ?? 0)

  return language === 'fr' ? `${formatted} $` : `$${formatted}`
}

function formatNumber(value: number | undefined, language: AppLanguage) {
  return new Intl.NumberFormat(language === 'fr' ? 'fr-CA' : 'en-US', {
    maximumFractionDigits: 0,
  }).format(value ?? 0)
}

function safeDivide(a: number, b: number) {
  return b > 0 ? a / b : 0
}

function getExpectedProgressPercent(monthKey: string) {
  if (monthKey !== getCurrentMonthKey()) return 0

  const daysInMonth = getDaysInMonth(monthKey)
  const currentDay = getCurrentDayOfMonth()

  return Number(((currentDay / daysInMonth) * 100).toFixed(2))
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-gray-50 p-3">
      <p className="text-[11px] uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-base font-semibold text-black">{value}</p>
    </div>
  )
}

export default function Home() {
  const router = useRouter()

  const [data, setData] = useState<DashboardRow[]>([])
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey())

  const language = getLanguage(profile?.language)
  const t = getText(language)

  useEffect(() => {
    const loadPage = async () => {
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

      const currentProfile: Profile = {
        ...profileData,
        language: getLanguage(profileData.language),
      }

      setProfile(currentProfile)

      let visibleProfilesQuery = supabase
        .from('profiles')
        .select('*')
        .neq('role', 'admin')
        .order('full_name', { ascending: true })

      if (currentProfile.role === 'rep') {
        visibleProfilesQuery = visibleProfilesQuery.eq('id', user.id)
      } else if (currentProfile.role === 'manager') {
        visibleProfilesQuery = visibleProfilesQuery.eq('team', currentProfile.team)
      }

      const { data: visibleProfilesData, error: visibleProfilesError } = await visibleProfilesQuery

      if (visibleProfilesError || !visibleProfilesData) {
        setData([])
        setLoading(false)
        return
      }

      const visibleProfiles = visibleProfilesData as Profile[]

      if (visibleProfiles.length === 0) {
        setData([])
        setLoading(false)
        return
      }

      const visibleRepIds = visibleProfiles.map((rep) => rep.id)
      const { startString, endString } = getMonthDateRange(monthKey)

      const { data: monthlyTargetsData, error: monthlyTargetsError } = await supabase
        .from('monthly_targets')
        .select('rep_id, month_key, target_revenue')
        .eq('month_key', monthKey)
        .in('rep_id', visibleRepIds)

      if (monthlyTargetsError) {
        console.error('Monthly targets load error:', monthlyTargetsError)
      }

      const { data: salesLogsData, error: salesLogsError } = await supabase
        .from('sales_logs')
        .select('rep_id, log_date, revenue_value, is_deleted')
        .in('rep_id', visibleRepIds)
        .eq('is_deleted', false)
        .gte('log_date', startString)
        .lt('log_date', endString)

      if (salesLogsError) {
        console.error('Sales logs load error:', salesLogsError)
      }

      const targets = (monthlyTargetsData ?? []) as MonthlyTargetRow[]
      const logs = (salesLogsData ?? []) as SalesLogRow[]

      const targetMap = new Map<string, number>()
      for (const row of targets) {
        targetMap.set(row.rep_id, Number(row.target_revenue || 0))
      }

      const revenueMap = new Map<string, number>()
      for (const log of logs) {
        const revenue = Number(log.revenue_value || 0)
        revenueMap.set(log.rep_id, (revenueMap.get(log.rep_id) ?? 0) + revenue)
      }

      const baseRows = visibleProfiles.map((rep) => {
        const targetRevenue = targetMap.get(rep.id) ?? 0
        const currentRevenue = revenueMap.get(rep.id) ?? 0
        const remainingRevenue = Math.max(targetRevenue - currentRevenue, 0)
        const daysRemainingInMonth = getDaysRemainingInMonth(monthKey)
        const requiredPerDayToStayGreen =
          monthKey === getCurrentMonthKey()
            ? safeDivide(remainingRevenue, Math.max(daysRemainingInMonth, 1))
            : 0
        const progressPercent =
          targetRevenue > 0 ? Number(((currentRevenue / targetRevenue) * 100).toFixed(2)) : 0

        return {
          rep_id: rep.id,
          full_name: rep.full_name,
          email: rep.email,
          role: rep.role,
          team: rep.team,
          month_key: monthKey,
          target_revenue: targetRevenue,
          current_revenue: currentRevenue,
          remaining_revenue: remainingRevenue,
          days_remaining_in_month: daysRemainingInMonth,
          required_per_day_to_stay_green: requiredPerDayToStayGreen,
          team_average_revenue: 0,
          team_rank: 0,
          global_rank: 0,
          progress_percent: progressPercent,
        } satisfies DashboardRow
      })

      const teamRowsMap = new Map<string, DashboardRow[]>()

      for (const row of baseRows) {
        if (!teamRowsMap.has(row.team)) {
          teamRowsMap.set(row.team, [])
        }
        teamRowsMap.get(row.team)!.push(row)
      }

      for (const [, rows] of teamRowsMap.entries()) {
        rows.sort((a, b) => {
          if (b.current_revenue !== a.current_revenue) {
            return b.current_revenue - a.current_revenue
          }
          return a.full_name.localeCompare(b.full_name)
        })
      }

      const globalSorted = [...baseRows].sort((a, b) => {
        if (b.current_revenue !== a.current_revenue) {
          return b.current_revenue - a.current_revenue
        }
        return a.full_name.localeCompare(b.full_name)
      })

      const enrichedRows = baseRows.map((row) => {
        const teamRows = teamRowsMap.get(row.team) ?? []
        const teamAverageRevenue = teamRows.length
          ? teamRows.reduce((sum, item) => sum + item.current_revenue, 0) / teamRows.length
          : 0

        const teamRank =
          teamRows.findIndex((item) => item.rep_id === row.rep_id) + 1

        const globalRank =
          globalSorted.findIndex((item) => item.rep_id === row.rep_id) + 1

        return {
          ...row,
          team_average_revenue: Number(teamAverageRevenue.toFixed(2)),
          team_rank: teamRank || 0,
          global_rank: globalRank || 0,
        }
      })

      enrichedRows.sort((a, b) => {
        if (b.current_revenue !== a.current_revenue) {
          return b.current_revenue - a.current_revenue
        }
        return a.full_name.localeCompare(b.full_name)
      })

      setData(enrichedRows)
      setLoading(false)
    }

    loadPage()
  }, [router, monthKey])

  const handleSignOut = async () => {
    await signOut()
    router.push('/login')
  }

  const subtitle = useMemo(() => {
    if (!profile) return t.dashboard.fallback
    return `${profile.full_name} · ${profile.role} · ${t.common.team} ${profile.team}`
  }, [profile, t])

  const getStatus = (row: DashboardRow) => {
    const actual = row.progress_percent

    if (row.month_key === getCurrentMonthKey()) {
      const expected = getExpectedProgressPercent(row.month_key)

      if (actual >= expected) {
        return {
          label: t.dashboard.onTrack,
          classes: 'border-green-200 bg-green-50 text-green-700',
        }
      }

      if (actual >= expected * 0.85) {
        return {
          label: t.dashboard.atRisk,
          classes: 'border-yellow-200 bg-yellow-50 text-yellow-700',
        }
      }

      return {
        label: t.dashboard.behind,
        classes: 'border-red-200 bg-red-50 text-red-700',
      }
    }

    if (actual >= 100) {
      return {
        label: t.dashboard.targetHit,
        classes: 'border-green-200 bg-green-50 text-green-700',
      }
    }

    if (actual >= 85) {
      return {
        label: t.dashboard.close,
        classes: 'border-yellow-200 bg-yellow-50 text-yellow-700',
      }
    }

    return {
      label: t.dashboard.belowTarget,
      classes: 'border-red-200 bg-red-50 text-red-700',
    }
  }

  const getStatusMessage = (row: DashboardRow) => {
    const status = getStatus(row)
    const requiredPerDay = row.required_per_day_to_stay_green ?? 0

    if (status.label === t.dashboard.onTrack) return t.dashboard.healthyPace

    if (status.label === t.dashboard.atRisk) {
      return interpolate(t.dashboard.needsPerDay, {
        value: formatCurrency(requiredPerDay, language),
      })
    }

    if (status.label === t.dashboard.behind) {
      return interpolate(t.dashboard.urgentRecovery, {
        value: formatCurrency(requiredPerDay, language),
      })
    }

    if (status.label === t.dashboard.targetHit) return t.dashboard.targetReached
    if (status.label === t.dashboard.close) return t.dashboard.closeToTarget
    return t.dashboard.belowSelectedMonth
  }

  return (
    <main className="min-h-screen bg-gray-50 text-black">
      <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-7xl md:px-6 md:py-8">
        <div className="sticky top-14 z-20 -mx-4 mb-4 border-b border-gray-200 bg-gray-50/95 px-4 pb-4 pt-2 backdrop-blur md:static md:mx-0 md:border-none md:bg-transparent md:px-0 md:pb-0 md:pt-0">
          <div className="flex flex-col gap-4 md:mb-8 md:flex-row md:items-start md:justify-between">
            <div>
              <h1 className="text-2xl font-bold md:text-3xl">{t.dashboard.title}</h1>
              <p className="mt-1 text-sm text-gray-600">{subtitle}</p>
            </div>

            <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:justify-end">
              <Link
                href="/leaderboard"
                className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                {t.common.leaderboard}
              </Link>

              <Link
                href="/stats"
                className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                {t.common.stats}
              </Link>

              <Link href="/practice" className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium">
               🎯 Pratique
              </Link>

              <Link
                href="/history"
                className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                {t.common.history}
              </Link>

              <Link
                href="/settings"
                className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                {t.common.settings}
              </Link>

              <Link
                href="/log-shift"
                className="flex h-11 items-center justify-center rounded-xl bg-[#C8102E] px-4 text-sm font-medium text-white"
              >
                {t.common.logShift}
              </Link>

              <button
                onClick={handleSignOut}
                className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                {t.common.signOut}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 md:mb-8 md:justify-center">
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

        {loading && (
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-600">
            {t.common.loading}
          </div>
        )}

        {!loading && data.length === 0 && (
          <div className="rounded-2xl border bg-white p-6">
            {t.dashboard.noData} {formatMonthLabel(monthKey, language)}.
          </div>
        )}

        {!loading && data.length > 0 && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.map((rep) => {
              const status = getStatus(rep)
              const progress = Math.min(rep.progress_percent, 100)

              return (
                <div
                  key={`${rep.rep_id}-${rep.month_key}`}
                  className="rounded-2xl border bg-white p-4 shadow-sm md:p-6"
                >
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-semibold md:text-xl">{rep.full_name}</h2>
                      <p className="mt-1 text-sm text-gray-500">
                        {t.common.team} {rep.team} · {rep.role}
                      </p>
                    </div>

                    <div
                      className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${status.classes}`}
                    >
                      {status.label}
                    </div>
                  </div>

                  <div className="mb-4 rounded-xl border bg-gray-50 p-3 text-sm text-gray-700">
                    {getStatusMessage(rep)}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <StatCard
                      label={t.common.revenue}
                      value={formatCurrency(rep.current_revenue, language)}
                    />
                    <StatCard
                      label={t.dashboard.target}
                      value={formatCurrency(rep.target_revenue, language)}
                    />
                    <StatCard
                      label={t.common.progress}
                      value={`${formatNumber(progress, language)}%`}
                    />
                    <StatCard
                      label={t.dashboard.remaining}
                      value={formatCurrency(rep.remaining_revenue, language)}
                    />
                    <StatCard
                      label={t.dashboard.daysLeft}
                      value={formatNumber(rep.days_remaining_in_month, language)}
                    />
                    <StatCard
                      label={t.dashboard.reqPerDay}
                      value={formatCurrency(rep.required_per_day_to_stay_green, language)}
                    />
                    <StatCard
                      label={t.dashboard.teamAvg}
                      value={formatCurrency(rep.team_average_revenue, language)}
                    />
                    <StatCard
                      label={t.dashboard.teamRank}
                      value={`#${formatNumber(rep.team_rank, language)}`}
                    />
                  </div>

                  <div className="mt-4">
                    <div className="h-2 overflow-hidden rounded-full bg-gray-200">
                      <div
                        className="h-full rounded-full bg-[#C8102E]"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 text-xs text-gray-500">
                    <span className="rounded-full border border-gray-200 px-2 py-1">
                      {t.dashboard.global} #{formatNumber(rep.global_rank, language)}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </main>
  )
}