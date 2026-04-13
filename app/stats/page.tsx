'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '../../lib/supabase'
import { getCurrentUser } from '../../lib/auth'
import {
  formatCurrency,
  getLanguage,
  getText,
  interpolate,
  type AppLanguage,
} from '../../lib/i18n'

type Profile = {
  id: string
  full_name: string
  email: string
  role: 'rep' | 'manager' | 'admin'
  team: string
  language?: string | null
}

type SalesLog = {
  id: string
  rep_id: string
  log_date: string
  closes_count: number | null
  revenue_value: number | null
  hours_worked: number | null
  is_deleted: boolean | null
  profiles?: { full_name: string; team: string; role: 'rep' | 'manager' | 'admin' } | null
}

type MonthlyBucket = {
  monthKey: string; label: string; revenue: number; closes: number; hours: number; shifts: number
}

type RepAggregate = {
  rep_id: string; full_name: string; team: string
  revenue: number; closes: number; hours: number; shifts: number
}

type LifetimeStatRow = {
  rep_id: string
  total_revenue: number | null; total_closes: number | null
  total_hours: number | null; total_shifts: number | null
  revenue_per_hour: number | null; avg_deal_size: number | null
}

type MonthlyStatRow = {
  rep_id: string; month_key: string
  revenue: number | null; closes: number | null; hours: number | null; shifts: number | null
}

type ActionableInsight = {
  key: string; title: string; summary: string; action: string
  tone: 'good' | 'bad' | 'neutral'; priority: number
}

type ScopeOption = { value: string; label: string }

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getMonthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function formatNumber(value: number, language: AppLanguage) {
  return new Intl.NumberFormat(language === 'fr' ? 'fr-CA' : 'en-CA', {
    maximumFractionDigits: 1,
  }).format(value || 0)
}

function formatPercent(value: number, language: AppLanguage) {
  const prefix = value > 0 ? '+' : ''
  return `${prefix}${new Intl.NumberFormat(language === 'fr' ? 'fr-CA' : 'en-CA', {
    minimumFractionDigits: 1, maximumFractionDigits: 1,
  }).format(value)}%`
}

function safeDivide(a: number, b: number) { return b > 0 ? a / b : 0 }

function getLocalToday() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

function getDaysPassedInMonth() { return getLocalToday().getDate() }

function getDaysInCurrentMonth() {
  const now = getLocalToday()
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
}

function getPreviousMonthDate() {
  const now = getLocalToday()
  return new Date(now.getFullYear(), now.getMonth() - 1, 1)
}

function getMonthLabel(monthKey: string, language: AppLanguage) {
  const [year, month] = monthKey.split('-').map(Number)
  return new Date(year, month - 1, 1).toLocaleDateString(
    language === 'fr' ? 'fr-CA' : 'en-CA', { month: 'short', year: 'numeric' }
  )
}

function formatDateLabel(dateString: string, language: AppLanguage) {
  return new Date(dateString).toLocaleDateString(
    language === 'fr' ? 'fr-CA' : 'en-CA', { month: 'short', day: 'numeric', year: 'numeric' }
  )
}

// ─── UI Components ────────────────────────────────────────────────────────────

function StatCard({ label, value, subtext }: { label: string; value: string; subtext?: string }) {
  return (
    <div className="rounded-2xl border bg-white p-4 shadow-sm">
      <p className="text-[11px] uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-lg font-semibold text-black">{value}</p>
      {subtext && <p className="mt-1 text-xs text-gray-500">{subtext}</p>}
    </div>
  )
}

function InsightCard({ title, value, tone = 'neutral', subtitle }: {
  title: string; value: string; tone?: 'neutral' | 'good' | 'bad'; subtitle?: string
}) {
  const toneClasses = tone === 'good' ? 'border-green-200 bg-green-50'
    : tone === 'bad' ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-white'
  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${toneClasses}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{title}</p>
      <p className="mt-2 text-lg font-semibold text-black">{value}</p>
      {subtitle && <p className="mt-1 text-sm text-gray-600">{subtitle}</p>}
    </div>
  )
}

function ActionableInsightCard({ insight, language }: { insight: ActionableInsight; language: AppLanguage }) {
  const t = getText(language)
  const toneClasses = insight.tone === 'good' ? 'border-green-200 bg-green-50'
    : insight.tone === 'bad' ? 'border-amber-200 bg-amber-50' : 'border-gray-200 bg-white'
  const badgeClasses = insight.tone === 'good' ? 'bg-green-100 text-green-800'
    : insight.tone === 'bad' ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-700'
  const badgeText = insight.tone === 'good' ? t.stats.positive
    : insight.tone === 'bad' ? t.stats.focus : t.stats.stable

  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${toneClasses}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-black">{insight.title}</p>
          <p className="mt-2 text-sm text-gray-700">{insight.summary}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-medium ${badgeClasses}`}>
          {badgeText}
        </span>
      </div>
      <div className="mt-3 rounded-xl bg-white/80 p-3 text-sm text-gray-800">
        <span className="font-medium">{t.stats.action}:</span> {insight.action}
      </div>
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function StatsPage() {
  const router = useRouter()

  const [profile, setProfile]             = useState<Profile | null>(null)
  const [language, setLanguage]           = useState<AppLanguage>('en')
  const [scopeOptions, setScopeOptions]   = useState<ScopeOption[]>([])
  const [scope, setScope]                 = useState<string>('__loading__')
  const [logs, setLogs]                   = useState<SalesLog[]>([])
  const [lifetimeRows, setLifetimeRows]   = useState<LifetimeStatRow[]>([])
  const [monthlyRows, setMonthlyRows]     = useState<MonthlyStatRow[]>([])
  const [loadingInit, setLoadingInit]     = useState(true)
  const [loadingStats, setLoadingStats]   = useState(false)

  const t = getText(language)

  const isSingleRepView = scope.startsWith('rep:') || profile?.role === 'rep'
  const isElevated      = profile?.role === 'manager' || profile?.role === 'admin'
  const showLeaderSection = isElevated && !isSingleRepView

  // ── Phase 1: load profile + build scope options ──────────────────────────────
  useEffect(() => {
    const init = async () => {
      const { user } = await getCurrentUser()
      if (!user) { router.push('/login'); return }

      const { data: profileData, error } = await supabase
        .from('profiles').select('*').eq('id', user.id).single()

      if (error || !profileData) { setLoadingInit(false); return }

      const lang = getLanguage(profileData.language)
      setLanguage(lang)
      setProfile(profileData as Profile)

      if (profileData.role === 'rep') {
        setScope(`rep:${user.id}`)
        setLoadingInit(false)
        return
      }

      // Build scope options for admin/manager
      const options: ScopeOption[] = []

      if (profileData.role === 'admin') {
        options.push({
          value: 'company',
          label: lang === 'fr' ? '🏢 Toute l\'entreprise' : '🏢 Company',
        })
      }

      let repsQuery = supabase
        .from('profiles')
        .select('id, full_name, team')
        .neq('role', 'admin')
        .order('team', { ascending: true })
        .order('full_name', { ascending: true })

      if (profileData.role === 'manager') {
        repsQuery = repsQuery.eq('team', profileData.team)
      }

      const { data: repsData } = await repsQuery
      const reps = (repsData ?? []) as { id: string; full_name: string; team: string }[]

      const teams = [...new Set(reps.map(r => r.team))].sort()
      for (const team of teams) {
        options.push({
          value: `team:${team}`,
          label: lang === 'fr' ? `👥 Équipe ${team}` : `👥 Team ${team}`,
        })
      }

      for (const rep of reps) {
        options.push({ value: `rep:${rep.id}`, label: `👤 ${rep.full_name}` })
      }

      setScopeOptions(options)

      const defaultScope = profileData.role === 'admin' ? 'company' : `team:${profileData.team}`
      setScope(defaultScope)
      setLoadingInit(false)
    }

    init()
  }, [router])

  // ── Phase 2: load stats based on scope ──────────────────────────────────────
  useEffect(() => {
    if (scope === '__loading__' || !profile) return

    const loadStats = async () => {
      setLoadingStats(true)

      // Determine filter
      let repIdFilter: string[] | null = null
      let singleRepId: string | null   = null

      if (scope.startsWith('rep:')) {
        singleRepId = scope.slice(4)
      } else if (scope.startsWith('team:')) {
        const teamName = scope.slice(5)
        const { data: teamReps } = await supabase
          .from('profiles').select('id').eq('team', teamName).neq('role', 'admin')
        repIdFilter = (teamReps ?? []).map((r: { id: string }) => r.id)
      }
      // 'company' → no filter (admin sees everything)

      const selectStr = `
        id, rep_id, log_date, closes_count, revenue_value, hours_worked, is_deleted,
        profiles!sales_logs_rep_id_fkey ( full_name, team, role )
      `

      let logsQ = supabase
        .from('sales_logs').select(selectStr)
        .eq('is_deleted', false).order('log_date', { ascending: true })

      let lifetimeQ = supabase.from('rep_lifetime_stats').select('*')

      let monthlyQ = supabase
        .from('rep_monthly_stats').select('*').order('month_key', { ascending: true })

      if (singleRepId) {
        logsQ      = logsQ.eq('rep_id', singleRepId)
        lifetimeQ  = lifetimeQ.eq('rep_id', singleRepId)
        monthlyQ   = monthlyQ.eq('rep_id', singleRepId)
      } else if (repIdFilter) {
        logsQ      = logsQ.in('rep_id', repIdFilter)
        lifetimeQ  = lifetimeQ.in('rep_id', repIdFilter)
        monthlyQ   = monthlyQ.in('rep_id', repIdFilter)
      }

      const [logsRes, lifetimeRes, monthlyRes] = await Promise.all([logsQ, lifetimeQ, monthlyQ])

      setLogs((logsRes.data ?? []) as unknown as SalesLog[])
      setLifetimeRows((lifetimeRes.data ?? []) as LifetimeStatRow[])
      setMonthlyRows((monthlyRes.data ?? []) as MonthlyStatRow[])
      setLoadingStats(false)
    }

    loadStats()
  }, [scope, profile])

  // ── Subtitle ──────────────────────────────────────────────────────────────────
  const subtitle = useMemo(() => {
    if (!profile) return t.stats.fallback
    if (profile.role === 'rep') return t.stats.repSubtitle
    if (scope === 'company') return t.stats.adminSubtitle
    if (scope.startsWith('team:')) return interpolate(t.stats.managerSubtitle, { team: scope.slice(5) })
    if (scope.startsWith('rep:')) {
      const opt = scopeOptions.find(o => o.value === scope)
      const name = opt?.label.replace('👤 ', '') ?? '...'
      return language === 'fr' ? `Vue individuelle — ${name}` : `Individual view — ${name}`
    }
    return t.stats.fallback
  }, [profile, scope, scopeOptions, language, t])

  // ── Computed ──────────────────────────────────────────────────────────────────
  const computed = useMemo(() => {
    const now              = getLocalToday()
    const currentMonthKey  = getMonthKey(now)
    const previousMonthKey = getMonthKey(getPreviousMonthDate())
    const currentYear      = now.getFullYear()

    let bestShiftRevenue = 0, bestShiftCloses = 0, bestShiftDate = ''
    let bestDayRevenue = 0, bestDayDate = ''

    const dailyRevenueMap = new Map<string, number>()
    const repMap          = new Map<string, RepAggregate>()

    for (const log of logs) {
      const revenue = Number(log.revenue_value || 0)
      const closes  = Number(log.closes_count  || 0)
      const hours   = Number(log.hours_worked  || 0)
      const logDate = log.log_date
      const repName = log.profiles?.full_name ?? t.history.unknownRep
      const team    = log.profiles?.team ?? '-'

      if (revenue > bestShiftRevenue) {
        bestShiftRevenue = revenue; bestShiftCloses = closes; bestShiftDate = logDate
      }

      dailyRevenueMap.set(logDate, (dailyRevenueMap.get(logDate) ?? 0) + revenue)

      if (!repMap.has(log.rep_id)) {
        repMap.set(log.rep_id, { rep_id: log.rep_id, full_name: repName, team, revenue: 0, closes: 0, hours: 0, shifts: 0 })
      }
      const b = repMap.get(log.rep_id)!
      b.revenue += revenue; b.closes += closes; b.hours += hours; b.shifts += 1
    }

    for (const [date, revenue] of dailyRevenueMap.entries()) {
      if (revenue > bestDayRevenue) { bestDayRevenue = revenue; bestDayDate = date }
    }

    const lifetimeTotals = lifetimeRows.reduce(
      (acc, row) => {
        acc.totalRevenue += Number(row.total_revenue || 0)
        acc.totalCloses  += Number(row.total_closes  || 0)
        acc.totalHours   += Number(row.total_hours   || 0)
        acc.totalShifts  += Number(row.total_shifts  || 0)
        return acc
      },
      { totalRevenue: 0, totalCloses: 0, totalHours: 0, totalShifts: 0 }
    )

    const lifetimeRevenuePerHour = safeDivide(lifetimeTotals.totalRevenue, lifetimeTotals.totalHours)
    const lifetimeAvgDealSize    = safeDivide(lifetimeTotals.totalRevenue, lifetimeTotals.totalCloses)

    const monthlyMap = new Map<string, MonthlyBucket>()
    for (const row of monthlyRows) {
      const mk = row.month_key
      if (!monthlyMap.has(mk)) monthlyMap.set(mk, { monthKey: mk, label: getMonthLabel(mk, language), revenue: 0, closes: 0, hours: 0, shifts: 0 })
      const b = monthlyMap.get(mk)!
      b.revenue += Number(row.revenue || 0); b.closes += Number(row.closes || 0)
      b.hours   += Number(row.hours   || 0); b.shifts += Number(row.shifts || 0)
    }

    const monthlyTrend = Array.from(monthlyMap.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    const lastSixMonths = monthlyTrend.slice(-6)

    const empty = (mk: string): MonthlyBucket => ({ monthKey: mk, label: getMonthLabel(mk, language), revenue: 0, closes: 0, hours: 0, shifts: 0 })
    const currentMonthBucket  = monthlyMap.get(currentMonthKey)  ?? empty(currentMonthKey)
    const previousMonthBucket = monthlyMap.get(previousMonthKey) ?? empty(previousMonthKey)

    const ytdRows   = monthlyRows.filter(r => r.month_key.startsWith(`${currentYear}-`))
    const ytdTotals = ytdRows.reduce(
      (acc, r) => {
        acc.revenue += Number(r.revenue || 0); acc.closes += Number(r.closes || 0)
        acc.hours   += Number(r.hours   || 0); acc.shifts += Number(r.shifts || 0)
        return acc
      },
      { revenue: 0, closes: 0, hours: 0, shifts: 0 }
    )

    const repLeaderboard = Array.from(repMap.values()).sort((a, b) => b.revenue - a.revenue)
    const topRep    = repLeaderboard[0] ?? null
    const lowestRep = repLeaderboard[repLeaderboard.length - 1] ?? null

    const avgRevenuePerShift = safeDivide(lifetimeTotals.totalRevenue, lifetimeTotals.totalShifts)
    const closesPerShift     = safeDivide(lifetimeTotals.totalCloses,   lifetimeTotals.totalShifts)
    const ytdRevPerHour      = safeDivide(ytdTotals.revenue, ytdTotals.hours)
    const ytdAvgDealSize     = safeDivide(ytdTotals.revenue, ytdTotals.closes)

    const currentRevPerHour      = safeDivide(currentMonthBucket.revenue,  currentMonthBucket.hours)
    const previousRevPerHour     = safeDivide(previousMonthBucket.revenue, previousMonthBucket.hours)
    const currentClosesPerShift  = safeDivide(currentMonthBucket.closes,   currentMonthBucket.shifts)
    const previousClosesPerShift = safeDivide(previousMonthBucket.closes,  previousMonthBucket.shifts)

    const revenueDelta       = currentMonthBucket.revenue - previousMonthBucket.revenue
    const closesDelta        = currentMonthBucket.closes  - previousMonthBucket.closes
    const hoursDelta         = currentMonthBucket.hours   - previousMonthBucket.hours
    const shiftsDelta        = currentMonthBucket.shifts  - previousMonthBucket.shifts
    const revPerHourDelta    = currentRevPerHour    - previousRevPerHour
    const closesPerShiftDelta = currentClosesPerShift - previousClosesPerShift

    const pct = (a: number, b: number) => b > 0 ? (a / b) * 100 : 0
    const revenueDeltaPercent       = pct(revenueDelta,       previousMonthBucket.revenue)
    const closesDeltaPercent        = pct(closesDelta,        previousMonthBucket.closes)
    const hoursDeltaPercent         = pct(hoursDelta,         previousMonthBucket.hours)
    const shiftsDeltaPercent        = pct(shiftsDelta,        previousMonthBucket.shifts)
    const revPerHourDeltaPercent    = pct(revPerHourDelta,    previousRevPerHour)
    const closesPerShiftDeltaPercent = pct(closesPerShiftDelta, previousClosesPerShift)

    const pacePerDay            = safeDivide(currentMonthBucket.revenue, getDaysPassedInMonth())
    const projectedMonthRevenue = pacePerDay * getDaysInCurrentMonth()

    let mostImprovedLabel: string = t.stats.notEnoughDataYet
    if (monthlyTrend.length >= 2) {
      const cur  = monthlyTrend[monthlyTrend.length - 1]
      const prev = monthlyTrend[monthlyTrend.length - 2]
      const diff = cur.revenue - prev.revenue
      const dp   = prev.revenue > 0 ? (diff / prev.revenue) * 100 : 0
      mostImprovedLabel = `${diff >= 0 ? '+' : ''}${formatCurrency(diff, language)} (${formatPercent(dp, language)})`
    }

    const actionableInsights: ActionableInsight[] = []
    const hasPrev = previousMonthBucket.revenue > 0 || previousMonthBucket.closes > 0 || previousMonthBucket.hours > 0 || previousMonthBucket.shifts > 0

    if (hasPrev) {
      if (previousMonthBucket.shifts > 0 && currentMonthBucket.shifts < previousMonthBucket.shifts * 0.85) {
        actionableInsights.push({ key: 'lower-activity', title: t.stats.lowerActivity, summary: interpolate(t.stats.lowerActivitySummary, { value: formatPercent(shiftsDeltaPercent, language) }), action: t.stats.lowerActivityAction, tone: 'bad', priority: 100 })
      }
      if (previousRevPerHour > 0 && currentRevPerHour < previousRevPerHour * 0.9 && currentMonthBucket.hours > 0) {
        actionableInsights.push({ key: 'efficiency-drop', title: t.stats.efficiencyDrop, summary: interpolate(t.stats.efficiencyDropSummary, { value: formatPercent(revPerHourDeltaPercent, language) }), action: t.stats.efficiencyDropAction, tone: 'bad', priority: 95 })
      }
      if (previousClosesPerShift > 0 && currentClosesPerShift < previousClosesPerShift * 0.9 && currentMonthBucket.shifts > 0) {
        actionableInsights.push({ key: 'closing-issue', title: t.stats.closingIssue, summary: interpolate(t.stats.closingIssueSummary, { value: formatPercent(closesPerShiftDeltaPercent, language) }), action: t.stats.closingIssueAction, tone: 'bad', priority: 90 })
      }
      if (previousMonthBucket.hours > 0 && currentMonthBucket.hours > previousMonthBucket.hours * 1.1 && currentMonthBucket.revenue <= previousMonthBucket.revenue * 1.02) {
        actionableInsights.push({ key: 'hours-up-output-flat', title: t.stats.moreTimeSameOutput, summary: interpolate(t.stats.moreTimeSameOutputSummary, { value: formatPercent(hoursDeltaPercent, language) }), action: t.stats.moreTimeSameOutputAction, tone: 'bad', priority: 85 })
      }
      if (currentMonthBucket.revenue > previousMonthBucket.revenue * 1.05 && currentRevPerHour > previousRevPerHour * 1.03) {
        actionableInsights.push({ key: 'strong-momentum', title: t.stats.strongMomentum, summary: interpolate(t.stats.strongMomentumSummary, { revenue: formatPercent(revenueDeltaPercent, language), efficiency: formatPercent(revPerHourDeltaPercent, language) }), action: t.stats.strongMomentumAction, tone: 'good', priority: 80 })
      }
      if (currentMonthBucket.revenue >= previousMonthBucket.revenue * 1.03 && currentMonthBucket.shifts < previousMonthBucket.shifts) {
        actionableInsights.push({ key: 'doing-more-with-less', title: t.stats.doingMoreWithLess, summary: interpolate(t.stats.doingMoreWithLessSummary, { value: formatPercent(shiftsDeltaPercent, language) }), action: t.stats.doingMoreWithLessAction, tone: 'good', priority: 70 })
      }
    }

    if (actionableInsights.length === 0) {
      actionableInsights.push(currentMonthBucket.revenue > 0 || currentMonthBucket.shifts > 0
        ? { key: 'stable', title: t.stats.stablePerformance, summary: t.stats.stablePerformanceSummary, action: t.stats.stablePerformanceAction, tone: 'neutral', priority: 10 }
        : { key: 'no-data', title: t.stats.noSignalYet, summary: t.stats.noSignalYetSummary, action: t.stats.noSignalYetAction, tone: 'neutral', priority: 1 }
      )
    }

    const sortedInsights = actionableInsights.sort((a, b) => b.priority - a.priority).slice(0, 4)

    return {
      totalRevenue: lifetimeTotals.totalRevenue, totalCloses: lifetimeTotals.totalCloses,
      totalHours: lifetimeTotals.totalHours, totalShifts: lifetimeTotals.totalShifts,
      ytdRevenue: ytdTotals.revenue, ytdCloses: ytdTotals.closes, ytdHours: ytdTotals.hours, ytdShifts: ytdTotals.shifts,
      currentMonthRevenue: currentMonthBucket.revenue, currentMonthCloses: currentMonthBucket.closes,
      currentMonthHours: currentMonthBucket.hours, currentMonthShifts: currentMonthBucket.shifts,
      previousMonthRevenue: previousMonthBucket.revenue, previousMonthCloses: previousMonthBucket.closes,
      previousMonthHours: previousMonthBucket.hours, previousMonthShifts: previousMonthBucket.shifts,
      revPerHourAllTime: lifetimeRevenuePerHour, avgDealSizeAllTime: lifetimeAvgDealSize,
      avgRevenuePerShift, closesPerShift, ytdRevPerHour, ytdAvgDealSize,
      currentRevPerHour, previousRevPerHour, currentClosesPerShift, previousClosesPerShift,
      revenueDelta, closesDelta, hoursDelta, shiftsDelta, revPerHourDelta, closesPerShiftDelta,
      revenueDeltaPercent, closesDeltaPercent, hoursDeltaPercent, shiftsDeltaPercent,
      revPerHourDeltaPercent, closesPerShiftDeltaPercent,
      pacePerDay, projectedMonthRevenue,
      bestShiftRevenue, bestShiftCloses, bestShiftDate, bestDayRevenue, bestDayDate,
      monthlyTrend, lastSixMonths, repLeaderboard, topRep, lowestRep,
      currentMonthKey, previousMonthKey, mostImprovedLabel,
      actionableInsights: sortedInsights, primaryActionableInsight: sortedInsights[0] ?? null,
    }
  }, [logs, lifetimeRows, monthlyRows, language, t])

  const loading = loadingInit || loadingStats

  if (loadingInit) {
    return (
      <main className="min-h-screen bg-gray-50 text-black">
        <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-7xl md:px-6 md:py-8">
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-600">{t.stats.loading}</div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gray-50 text-black">
      <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-7xl md:px-6 md:py-8">

        {/* Header */}
        <div className="sticky top-14 z-20 -mx-4 mb-4 border-b border-gray-200 bg-gray-50/95 px-4 pb-4 pt-2 backdrop-blur md:static md:mx-0 md:mb-8 md:border-none md:bg-transparent md:px-0 md:pb-0 md:pt-0">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <h1 className="text-2xl font-bold md:text-3xl">{t.stats.title}</h1>
              <p className="mt-1 text-sm text-gray-600">{subtitle}</p>
            </div>
            <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:justify-end">
              <Link href="/" className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium">{t.common.dashboard}</Link>
              <Link href="/leaderboard" className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium">{t.common.leaderboard}</Link>
              <Link href="/history" className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium">{t.common.history}</Link>
              <Link href="/log-shift" className="flex h-11 items-center justify-center rounded-xl bg-[#C8102E] px-4 text-sm font-medium text-white">{t.common.logShift}</Link>
            </div>
          </div>

          {/* Scope selector — only for admin/manager */}
          {isElevated && scopeOptions.length > 0 && (
            <div className="mt-4">
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium outline-none md:max-w-xs"
              >
                {scopeOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Stats loading spinner */}
        {loadingStats && (
          <div className="mb-4 rounded-xl border bg-white p-3 text-center text-sm text-gray-500">
            {t.common.loading}
          </div>
        )}

        <div className={`space-y-6 ${loadingStats ? 'opacity-40 pointer-events-none' : ''}`}>

          <section>
            <h2 className="mb-3 text-sm font-medium text-gray-500">{t.stats.performanceSnapshot}</h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              <InsightCard title={t.stats.currentMonthRevenue} value={formatCurrency(computed.currentMonthRevenue, language)} subtitle={`${computed.currentMonthKey} total`} />
              <InsightCard
                title={t.stats.projectedMonthFinish}
                value={formatCurrency(computed.projectedMonthRevenue, language)}
                subtitle={interpolate(t.stats.perDayPace, { value: formatCurrency(computed.pacePerDay, language) })}
                tone={computed.projectedMonthRevenue >= computed.currentMonthRevenue ? 'good' : 'neutral'}
              />
              <InsightCard
                title={t.stats.revenueVsLastMonth}
                value={`${computed.revenueDelta >= 0 ? '+' : ''}${formatCurrency(computed.revenueDelta, language)}`}
                subtitle={computed.previousMonthRevenue > 0 ? interpolate(t.stats.vsPreviousMonth, { value: formatPercent(computed.revenueDeltaPercent, language) }) : t.stats.noPreviousRevenue}
                tone={computed.revenueDelta > 0 ? 'good' : computed.revenueDelta < 0 ? 'bad' : 'neutral'}
              />
              <InsightCard
                title={t.stats.mostImportantSignal}
                value={computed.primaryActionableInsight ? computed.primaryActionableInsight.title : computed.currentMonthRevenue >= computed.previousMonthRevenue ? t.stats.momentumUp : t.stats.paceNeedsAttention}
                subtitle={computed.primaryActionableInsight ? computed.primaryActionableInsight.action : computed.currentMonthRevenue >= computed.previousMonthRevenue ? t.stats.outperformingLastMonth : t.stats.trailingLastMonth}
                tone={computed.primaryActionableInsight ? computed.primaryActionableInsight.tone : computed.currentMonthRevenue >= computed.previousMonthRevenue ? 'good' : 'bad'}
              />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-medium text-gray-500">{t.stats.allTime}</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <StatCard label={t.common.revenue} value={formatCurrency(computed.totalRevenue, language)} />
              <StatCard label={t.common.closes} value={formatNumber(computed.totalCloses, language)} />
              <StatCard label={t.common.hours} value={formatNumber(computed.totalHours, language)} />
              <StatCard label={t.common.shifts} value={formatNumber(computed.totalShifts, language)} />
              <StatCard label={t.history.revPerHour} value={formatCurrency(computed.revPerHourAllTime, language)} />
              <StatCard label={t.stats.avgDealSize ?? 'Avg Deal Size'} value={formatCurrency(computed.avgDealSizeAllTime, language)} />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-medium text-gray-500">{t.stats.ytd}</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <StatCard label={t.common.revenue} value={formatCurrency(computed.ytdRevenue, language)} />
              <StatCard label={t.common.closes} value={formatNumber(computed.ytdCloses, language)} />
              <StatCard label={t.common.hours} value={formatNumber(computed.ytdHours, language)} />
              <StatCard label={t.common.shifts} value={formatNumber(computed.ytdShifts, language)} />
              <StatCard label={t.history.revPerHour} value={formatCurrency(computed.ytdRevPerHour, language)} />
              <StatCard label={t.stats.avgDealSize ?? 'Avg Deal Size'} value={formatCurrency(computed.ytdAvgDealSize, language)} />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-medium text-gray-500">{t.stats.currentVsPrevious}</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
              <StatCard label={t.stats.thisRevenue} value={formatCurrency(computed.currentMonthRevenue, language)} />
              <StatCard label={t.stats.lastRevenue} value={formatCurrency(computed.previousMonthRevenue, language)} />
              <StatCard label={t.stats.revenueChange} value={`${computed.revenueDelta >= 0 ? '+' : ''}${formatCurrency(computed.revenueDelta, language)}`} subtext={computed.previousMonthRevenue > 0 ? formatPercent(computed.revenueDeltaPercent, language) : t.stats.noPriorBaseline} />
              <StatCard label={t.stats.thisCloses} value={formatNumber(computed.currentMonthCloses, language)} />
              <StatCard label={t.stats.lastCloses} value={formatNumber(computed.previousMonthCloses, language)} />
              <StatCard label={t.stats.closeChange} value={`${computed.closesDelta >= 0 ? '+' : ''}${formatNumber(computed.closesDelta, language)}`} subtext={computed.previousMonthCloses > 0 ? formatPercent(computed.closesDeltaPercent, language) : t.stats.noPriorBaseline} />
              <StatCard label={t.stats.thisRevPerHour} value={formatCurrency(computed.currentRevPerHour, language)} />
              <StatCard label={t.stats.lastRevPerHour} value={formatCurrency(computed.previousRevPerHour, language)} />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-medium text-gray-500">{t.stats.improvementMetrics}</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <StatCard label={t.stats.revenuePerShift} value={formatCurrency(computed.avgRevenuePerShift, language)} />
              <StatCard label={t.stats.closesPerShift} value={formatNumber(computed.closesPerShift, language)} />
              <StatCard label={t.stats.currentMonthShifts} value={formatNumber(computed.currentMonthShifts, language)} />
              <StatCard label={t.stats.currentMonthHours} value={formatNumber(computed.currentMonthHours, language)} />
              <StatCard label={t.stats.bestShift} value={formatCurrency(computed.bestShiftRevenue, language)} />
              <StatCard label={t.stats.bestDay} value={formatCurrency(computed.bestDayRevenue, language)} subtext={computed.bestDayDate ? formatDateLabel(computed.bestDayDate, language) : undefined} />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-medium text-gray-500">{t.stats.monthlyTrend}</h2>
            <div className="rounded-2xl border bg-white p-4 shadow-sm">
              {computed.lastSixMonths.length === 0 ? (
                <p className="text-sm text-gray-500">{t.stats.noMonthlyTrend}</p>
              ) : (
                <div className="space-y-4">
                  {computed.lastSixMonths.map((month) => {
                    const maxRevenue = Math.max(...computed.lastSixMonths.map(i => i.revenue), 1)
                    const width = (month.revenue / maxRevenue) * 100
                    return (
                      <div key={month.monthKey}>
                        <div className="mb-1 flex items-center justify-between text-sm">
                          <span className="font-medium">{month.label}</span>
                          <span className="text-gray-600">
                            {formatCurrency(month.revenue, language)} · {formatNumber(month.closes, language)} {t.common.closes.toLowerCase()}
                          </span>
                        </div>
                        <div className="h-3 overflow-hidden rounded-full bg-gray-100">
                          <div className="h-full rounded-full bg-[#C8102E]" style={{ width: `${width}%` }} />
                        </div>
                        <div className="mt-1 text-xs text-gray-500">
                          {formatNumber(month.shifts, language)} {t.common.shifts.toLowerCase()} · {formatNumber(month.hours, language)} {t.common.hours.toLowerCase()}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-medium text-gray-500">{t.stats.actionableInsights}</h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {computed.actionableInsights.map(insight => (
                <ActionableInsightCard key={insight.key} insight={insight} language={language} />
              ))}
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-medium text-gray-500">{t.stats.coachingInsights}</h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              <InsightCard title={t.stats.bestShift} value={formatCurrency(computed.bestShiftRevenue, language)} subtitle={computed.bestShiftDate ? `${formatDateLabel(computed.bestShiftDate, language)} · ${formatNumber(computed.bestShiftCloses, language)} ${t.common.closes.toLowerCase()}` : t.stats.noShiftData} tone="good" />
              <InsightCard title={t.stats.bestDay} value={formatCurrency(computed.bestDayRevenue, language)} subtitle={computed.bestDayDate ? formatDateLabel(computed.bestDayDate, language) : t.stats.noDailyData} tone="good" />
              <InsightCard title={t.stats.monthOverMonthTrend} value={computed.mostImprovedLabel} subtitle={t.stats.revenueMovementCompared} tone={computed.revenueDelta >= 0 ? 'good' : 'bad'} />
              <InsightCard title={t.stats.efficiencyCheck} value={formatCurrency(computed.currentRevPerHour, language)} subtitle={computed.currentRevPerHour >= computed.previousRevPerHour ? t.stats.efficiencyImproving : t.stats.efficiencyBelow} tone={computed.currentRevPerHour >= computed.previousRevPerHour ? 'good' : 'bad'} />
            </div>
          </section>

          {/* Leader snapshot — only when viewing multiple reps as elevated role */}
          {showLeaderSection && (
            <section>
              <h2 className="mb-3 text-sm font-medium text-gray-500">{t.stats.teamCompanyLeaderSnapshot}</h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                <InsightCard title={t.stats.topPerformer} value={computed.topRep ? computed.topRep.full_name : t.common.loading} subtitle={computed.topRep ? `${formatCurrency(computed.topRep.revenue, language)} · ${formatNumber(computed.topRep.shifts, language)} ${t.common.shifts.toLowerCase()}` : undefined} tone="good" />
                <InsightCard title={t.stats.needsAttention} value={computed.lowestRep ? computed.lowestRep.full_name : t.common.loading} subtitle={computed.lowestRep ? `${formatCurrency(computed.lowestRep.revenue, language)} ${t.common.revenue.toLowerCase()}` : undefined} tone="bad" />
                <InsightCard
                  title={t.stats.trackedReps}
                  value={formatNumber(computed.repLeaderboard.length, language)}
                  subtitle={scope.startsWith('team:') ? interpolate(t.stats.visibleWithinTeam, { team: scope.slice(5) }) : t.stats.visibleCompany}
                />
              </div>

              {computed.repLeaderboard.length > 0 && (
                <div className="mt-4 rounded-2xl border bg-white p-4 shadow-sm">
                  <h3 className="mb-3 text-sm font-semibold text-gray-700">{t.stats.revenueRanking}</h3>
                  <div className="space-y-3">
                    {computed.repLeaderboard.slice(0, 8).map((rep, index) => (
                      <div key={rep.rep_id} className="flex flex-col gap-2 rounded-xl border border-gray-100 bg-gray-50 p-3 md:flex-row md:items-center md:justify-between">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-black px-2 py-1 text-xs font-semibold text-white">#{index + 1}</span>
                            <p className="truncate font-medium">{rep.full_name}</p>
                          </div>
                          <p className="mt-1 text-sm text-gray-500">
                            {t.common.team} {rep.team} · {formatNumber(rep.shifts, language)} {t.common.shifts.toLowerCase()} · {formatNumber(rep.hours, language)} {t.common.hours.toLowerCase()}
                          </p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 md:w-[320px]">
                          <div className="rounded-lg bg-white p-2 text-sm">
                            <div className="text-[11px] uppercase tracking-wide text-gray-500">{t.common.revenue}</div>
                            <div className="mt-1 font-semibold">{formatCurrency(rep.revenue, language)}</div>
                          </div>
                          <div className="rounded-lg bg-white p-2 text-sm">
                            <div className="text-[11px] uppercase tracking-wide text-gray-500">{t.history.revPerHour}</div>
                            <div className="mt-1 font-semibold">{formatCurrency(safeDivide(rep.revenue, rep.hours), language)}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

        </div>
      </div>
    </main>
  )
}