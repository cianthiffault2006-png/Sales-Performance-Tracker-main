'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '../../lib/supabase'
import { getCurrentUser } from '../../lib/auth'
import { AppLanguage, getLanguage, getText, interpolate } from '../../lib/i18n'

type Profile = {
  id: string
  full_name: string
  email: string
  role: 'rep' | 'manager' | 'admin'
  team: string
  language: AppLanguage
}

type VisibleRep = {
  id: string
  full_name: string
  email: string
  role: 'rep' | 'manager' | 'admin'
  team: string
  is_hidden: boolean
}

type LeaderboardRow = {
  rep_id: string
  full_name: string
  email: string
  role: 'rep' | 'manager' | 'admin'
  team: string
  is_hidden: boolean
  current_revenue: number
  target_revenue: number
  progress_percent: number
  closes: number
  shifts: number
  team_rank: number
  global_rank: number
}

type Period = 'month' | 'week' | 'ytd' | 'alltime'

const PERIODS: { key: Period; labelEn: string; labelFr: string }[] = [
  { key: 'month',   labelEn: 'This Month',    labelFr: 'Ce mois'         },
  { key: 'week',    labelEn: 'This Week',     labelFr: 'Cette semaine'   },
  { key: 'ytd',     labelEn: 'YTD',           labelFr: 'Cumul annuel'    },
  { key: 'alltime', labelEn: 'All Time',      labelFr: 'Depuis toujours' },
]

function fmt(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function getDateRange(period: Period): { startString: string; endString: string } {
  const today = new Date()

  if (period === 'month') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1)
    const end   = new Date(today.getFullYear(), today.getMonth() + 1, 1)
    return { startString: fmt(start), endString: fmt(end) }
  }

  if (period === 'week') {
    const day    = today.getDay()
    const offset = day === 0 ? -6 : 1 - day
    const mon    = new Date(today); mon.setDate(today.getDate() + offset)
    const sun    = new Date(mon);   sun.setDate(mon.getDate() + 7)
    return { startString: fmt(mon), endString: fmt(sun) }
  }

  if (period === 'ytd') {
    const start = new Date(today.getFullYear(), 0, 1)
    const end   = new Date(today.getFullYear() + 1, 0, 1)
    return { startString: fmt(start), endString: fmt(end) }
  }

  return { startString: '2000-01-01', endString: '2100-01-01' }
}

function getCurrentMonthKey() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
}

function formatCurrency(value: number | undefined, language: AppLanguage) {
  const formatted = new Intl.NumberFormat(language === 'fr' ? 'fr-CA' : 'en-US', {
    maximumFractionDigits: 0,
  }).format(value ?? 0)
  return language === 'fr' ? `${formatted} $` : `$${formatted}`
}

function formatPercent(value: number | undefined, language: AppLanguage) {
  return `${new Intl.NumberFormat(language === 'fr' ? 'fr-CA' : 'en-US', {
    maximumFractionDigits: 0,
  }).format(value ?? 0)}%`
}

function LeaderboardStat({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="rounded-xl bg-gray-50 p-3">
      <p className="text-[11px] uppercase tracking-wide text-gray-500">{label}</p>
      <p className={`mt-1 text-sm font-semibold ${muted ? 'text-gray-300' : 'text-black'}`}>{value}</p>
    </div>
  )
}

export default function LeaderboardPage() {
  const router = useRouter()
  const [profile, setProfile]   = useState<Profile | null>(null)
  const [data, setData]         = useState<LeaderboardRow[]>([])
  const [loading, setLoading]   = useState(true)
  const [period, setPeriod]     = useState<Period>('month')

  const language = getLanguage(profile?.language)
  const t        = getText(language)
  const isRep    = profile?.role === 'rep'
  const isElevated = profile?.role === 'admin' || profile?.role === 'manager'

  const periodLabel = (p: Period) => {
    const found = PERIODS.find(x => x.key === p)
    return language === 'fr' ? found?.labelFr : found?.labelEn
  }

  const prevPeriod = () => {
    const idx = PERIODS.findIndex(p => p.key === period)
    setPeriod(PERIODS[(idx + PERIODS.length - 1) % PERIODS.length].key)
  }

  const nextPeriod = () => {
    const idx = PERIODS.findIndex(p => p.key === period)
    setPeriod(PERIODS[(idx + 1) % PERIODS.length].key)
  }

  useEffect(() => {
    const loadPage = async () => {
      setLoading(true)

      const { user } = await getCurrentUser()
      if (!user) { router.push('/login'); return }

      const { data: profileData, error: profileError } = await supabase
        .from('profiles').select('*').eq('id', user.id).single()

      if (profileError || !profileData) { setLoading(false); return }

      const currentProfile = {
        ...profileData,
        language: getLanguage(profileData.language),
      } as Profile

      setProfile(currentProfile)

      let repsQuery = supabase
        .from('profiles')
        .select('id, full_name, email, role, team, is_hidden')
        .neq('role', 'admin')
        .order('full_name', { ascending: true })

      if (currentProfile.role !== 'admin') {
        repsQuery = repsQuery.eq('team', currentProfile.team)
      }

      const { data: repsData, error: repsError } = await repsQuery
      if (repsError || !repsData) { setData([]); setLoading(false); return }

      const reps = repsData as VisibleRep[]
      if (reps.length === 0) { setData([]); setLoading(false); return }

      const repIds          = reps.map(r => r.id)
      const { startString, endString } = getDateRange(period)
      const monthKey        = getCurrentMonthKey()

      const [logsRes, targetsRes] = await Promise.all([
        supabase
          .from('sales_logs')
          .select('rep_id, revenue_value, closes_count')
          .in('rep_id', repIds)
          .eq('is_deleted', false)
          .gte('log_date', startString)
          .lt('log_date', endString),
        period === 'month'
          ? supabase
              .from('monthly_targets')
              .select('rep_id, target_revenue')
              .eq('month_key', monthKey)
              .in('rep_id', repIds)
          : Promise.resolve({ data: [], error: null }),
      ])

      const revenueMap = new Map<string, number>()
      const closesMap  = new Map<string, number>()
      const shiftsMap  = new Map<string, number>()

      for (const log of (logsRes.data ?? [])) {
        const rev = Number(log.revenue_value || 0)
        const cls = Number(log.closes_count  || 0)
        revenueMap.set(log.rep_id, (revenueMap.get(log.rep_id) ?? 0) + rev)
        closesMap.set(log.rep_id,  (closesMap.get(log.rep_id)  ?? 0) + cls)
        shiftsMap.set(log.rep_id,  (shiftsMap.get(log.rep_id)  ?? 0) + 1)
      }

      const targetMap = new Map<string, number>()
      for (const t of (targetsRes.data ?? [])) {
        targetMap.set(t.rep_id, Number(t.target_revenue || 0))
      }

      // Build rows — exclude hidden reps from ranking but show them greyed out for elevated roles
      const activeReps  = reps.filter(r => !r.is_hidden)
      const allReps     = isElevated ? reps : activeReps

      const baseRows: LeaderboardRow[] = allReps.map(rep => {
        const currentRevenue = revenueMap.get(rep.id) ?? 0
        const targetRevenue  = targetMap.get(rep.id)  ?? 0
        const progressPercent = targetRevenue > 0
          ? Number(((currentRevenue / targetRevenue) * 100).toFixed(2))
          : 0

        return {
          rep_id: rep.id,
          full_name: rep.full_name,
          email: rep.email,
          role: rep.role,
          team: rep.team,
          is_hidden: rep.is_hidden ?? false,
          current_revenue: currentRevenue,
          target_revenue:  targetRevenue,
          progress_percent: progressPercent,
          closes: closesMap.get(rep.id) ?? 0,
          shifts: shiftsMap.get(rep.id) ?? 0,
          team_rank: 0,
          global_rank: 0,
        }
      })

      // Rank only active (non-hidden) reps by revenue
      const globalSorted = [...baseRows]
        .filter(r => !r.is_hidden)
        .sort((a, b) =>
          b.current_revenue !== a.current_revenue
            ? b.current_revenue - a.current_revenue
            : a.full_name.localeCompare(b.full_name)
        )

      const teamRowsMap = new Map<string, LeaderboardRow[]>()
      for (const row of baseRows.filter(r => !r.is_hidden)) {
        if (!teamRowsMap.has(row.team)) teamRowsMap.set(row.team, [])
        teamRowsMap.get(row.team)!.push(row)
      }
      for (const [, rows] of teamRowsMap.entries()) {
        rows.sort((a, b) =>
          b.current_revenue !== a.current_revenue
            ? b.current_revenue - a.current_revenue
            : a.full_name.localeCompare(b.full_name)
        )
      }

      const finalRows = baseRows.map(row => ({
        ...row,
        global_rank: row.is_hidden ? 0 : globalSorted.findIndex(r => r.rep_id === row.rep_id) + 1,
        team_rank:   row.is_hidden ? 0 : (teamRowsMap.get(row.team)?.findIndex(r => r.rep_id === row.rep_id) ?? -1) + 1,
      }))

      // Sort: active by revenue, hidden at bottom
      finalRows.sort((a, b) => {
        if (a.is_hidden !== b.is_hidden) return a.is_hidden ? 1 : -1
        if (b.current_revenue !== a.current_revenue) return b.current_revenue - a.current_revenue
        return a.full_name.localeCompare(b.full_name)
      })

      setData(finalRows)
      setLoading(false)
    }

    loadPage()
  }, [router, period])

  const subtitle = profile
    ? profile.role === 'admin'
      ? t.leaderboard.adminSubtitle
      : interpolate(t.leaderboard.teamSubtitle, { team: profile.team })
    : t.leaderboard.fallback

  const showTargets = period === 'month'

  return (
    <main className="min-h-screen bg-gray-50 text-black">
      <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-6xl md:px-6 md:py-8">

        {/* Header */}
        <div className="sticky top-14 z-20 -mx-4 mb-4 border-b border-gray-200 bg-gray-50/95 px-4 pb-4 pt-2 backdrop-blur md:static md:mx-0 md:border-none md:bg-transparent md:px-0 md:pb-0 md:pt-0">
          <div className="flex flex-col gap-4 md:mb-6 md:flex-row md:items-start md:justify-between">
            <div>
              <h1 className="text-2xl font-bold md:text-3xl">{t.leaderboard.title}</h1>
              <p className="mt-1 text-sm text-gray-600">{subtitle}</p>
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

          {/* Period switcher */}
          <div className="flex items-center justify-between gap-3 md:justify-center">
            <button
              onClick={prevPeriod}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-300 bg-white text-base font-medium"
            >
              ←
            </button>
            <div className="flex-1 text-center md:flex-none md:min-w-[200px]">
              <p className="text-base font-bold md:text-lg">{periodLabel(period)}</p>
              <div className="mt-1 flex justify-center gap-1">
                {PERIODS.map(p => (
                  <span
                    key={p.key}
                    className={`text-[8px] ${p.key === period ? 'text-[#C8102E]' : 'text-gray-300'}`}
                  >
                    ●
                  </span>
                ))}
              </div>
            </div>
            <button
              onClick={nextPeriod}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-300 bg-white text-base font-medium"
            >
              →
            </button>
          </div>
        </div>

        {loading && (
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-600">{t.leaderboard.loading}</div>
        )}

        {!loading && data.length === 0 && (
          <div className="rounded-2xl border bg-white p-6">
            {t.leaderboard.noData} {periodLabel(period)}.
          </div>
        )}

        {!loading && data.length > 0 && (
          <>
            {/* Mobile cards */}
            <div className="space-y-4 md:hidden">
              {data.map((rep, index) => {
                const displayRank  = profile?.role === 'admin' ? rep.global_rank : rep.team_rank || index + 1
                const isTop        = !rep.is_hidden && index === 0
                const isCurrentUser = profile?.id === rep.rep_id

                return (
                  <div
                    key={rep.rep_id}
                    className={`rounded-2xl border bg-white p-4 shadow-sm
                      ${isTop ? 'border-yellow-300 bg-yellow-50/50' : ''}
                      ${isCurrentUser ? 'ring-2 ring-black ring-inset' : ''}
                      ${rep.is_hidden ? 'opacity-40' : ''}
                    `}
                  >
                    <div className="mb-4 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {!rep.is_hidden && (
                            <span className="rounded-full bg-black px-2.5 py-1 text-xs font-semibold text-white">
                              #{displayRank}
                            </span>
                          )}
                          {isTop && (
                            <span className="rounded-full border border-yellow-300 bg-yellow-100 px-2.5 py-1 text-xs font-semibold text-yellow-800">
                              {t.leaderboard.topRep}
                            </span>
                          )}
                          {isCurrentUser && (
                            <span className="rounded-full border border-gray-300 bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-800">
                              {t.leaderboard.you}
                            </span>
                          )}
                          {rep.is_hidden && isElevated && (
                            <span className="rounded-full border border-gray-200 bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-400">
                              {language === 'fr' ? 'Masqué' : 'Hidden'}
                            </span>
                          )}
                        </div>
                        <h2 className="mt-3 truncate text-lg font-semibold">{rep.full_name}</h2>
                        <p className="mt-1 text-sm text-gray-500">{t.common.team} {rep.team} · {rep.role}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <LeaderboardStat
                        label={t.common.revenue}
                        value={formatCurrency(rep.current_revenue, language)}
                      />
                      {showTargets ? (
                        <LeaderboardStat
                          label={t.common.target}
                          value={isRep ? '??' : formatCurrency(rep.target_revenue, language)}
                          muted={isRep}
                        />
                      ) : (
                        <LeaderboardStat label={t.common.closes} value={String(rep.closes)} />
                      )}
                      {showTargets ? (
                        <LeaderboardStat
                          label={t.common.progress}
                          value={isRep ? '??' : formatPercent(rep.progress_percent, language)}
                          muted={isRep}
                        />
                      ) : (
                        <LeaderboardStat label={t.common.shifts} value={String(rep.shifts)} />
                      )}
                      {!rep.is_hidden && (
                        <LeaderboardStat label={t.common.rank} value={`#${displayRank}`} />
                      )}
                    </div>

                    {showTargets && !rep.is_hidden && !isRep && (
                      <div className="mt-4">
                        <div className="h-2 overflow-hidden rounded-full bg-gray-200">
                          <div
                            className="h-full rounded-full bg-[#C8102E]"
                            style={{ width: `${Math.min(rep.progress_percent ?? 0, 100)}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-hidden rounded-2xl border bg-white shadow-sm md:block">
              <div className="grid grid-cols-6 gap-4 border-b bg-gray-50 p-4 text-sm font-semibold text-gray-600">
                <div>{t.common.rank}</div>
                <div>{t.leaderboard.name}</div>
                <div>{t.common.team}</div>
                <div>{t.common.revenue}</div>
                <div>{showTargets ? t.common.target : t.common.closes}</div>
                <div>{showTargets ? t.common.progress : t.common.shifts}</div>
              </div>

              {data.map((rep, index) => {
                const isTop         = !rep.is_hidden && index === 0
                const isCurrentUser = profile?.id === rep.rep_id
                const displayRank   = profile?.role === 'admin' ? rep.global_rank : rep.team_rank || index + 1

                return (
                  <div
                    key={rep.rep_id}
                    className={`grid grid-cols-6 items-center gap-4 border-b p-4
                      ${isTop ? 'bg-yellow-50' : ''}
                      ${isCurrentUser ? 'ring-2 ring-black ring-inset' : ''}
                      ${rep.is_hidden ? 'opacity-40' : ''}
                    `}
                  >
                    <div className="font-bold">
                      {rep.is_hidden
                        ? <span className="text-xs text-gray-400">{language === 'fr' ? 'Masqué' : 'Hidden'}</span>
                        : `#${displayRank}`
                      }
                    </div>
                    <div>
                      <div className="font-medium">{rep.full_name}</div>
                      <div className="text-xs text-gray-500">{rep.role}</div>
                    </div>
                    <div>{rep.team}</div>
                    <div>{formatCurrency(rep.current_revenue, language)}</div>

                    {/* Target / Closes column */}
                    <div>
                      {showTargets
                        ? isRep
                          ? <span className="font-semibold text-gray-300">??</span>
                          : formatCurrency(rep.target_revenue, language)
                        : rep.closes
                      }
                    </div>

                    {/* Progress / Shifts column */}
                    <div>
                      {showTargets
                        ? isRep
                          ? <span className="font-semibold text-gray-300">??</span>
                          : (
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-20 overflow-hidden rounded-full bg-gray-200">
                                <div
                                  className="h-full rounded-full bg-[#C8102E]"
                                  style={{ width: `${Math.min(rep.progress_percent ?? 0, 100)}%` }}
                                />
                              </div>
                              <span className="text-sm">{formatPercent(rep.progress_percent, language)}</span>
                            </div>
                          )
                        : rep.shifts
                      }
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