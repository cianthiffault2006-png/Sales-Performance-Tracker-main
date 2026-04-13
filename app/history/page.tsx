'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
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

type RepOption = {
  id: string
  full_name: string
  team: string
}

type ShiftRow = {
  id: string
  rep_id: string
  log_date: string
  closes_count: number
  revenue_value: number
  hours_worked: number
  created_at: string
  updated_at: string | null
  updated_by: string | null
  is_deleted: boolean
  deleted_at: string | null
  deleted_by: string | null
  profiles: {
    full_name: string
    team: string
    role: 'rep' | 'manager' | 'admin'
  } | null
}

function formatCurrency(value: number | undefined, language: AppLanguage) {
  const formatted = new Intl.NumberFormat(language === 'fr' ? 'fr-CA' : 'en-US', {
    maximumFractionDigits: 0,
  }).format(value ?? 0)
  return language === 'fr' ? `${formatted} $` : `$${formatted}`
}

function formatDate(value: string | null | undefined, language: AppLanguage) {
  if (!value) return '-'
  return new Date(value + 'T12:00:00').toLocaleDateString(language === 'fr' ? 'fr-CA' : 'en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  })
}

function formatDateTime(value: string | null | undefined, language: AppLanguage) {
  if (!value) return '-'
  return new Date(value).toLocaleString(language === 'fr' ? 'fr-CA' : 'en-US', {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

export default function HistoryPage() {
  const router = useRouter()

  const [profile, setProfile] = useState<Profile | null>(null)
  const [reps, setReps] = useState<RepOption[]>([])
  const [rows, setRows] = useState<ShiftRow[]>([])
  const [loading, setLoading] = useState(true)
  const [statusMessage, setStatusMessage] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [teamFilter, setTeamFilter] = useState('all')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)

  const [editForm, setEditForm] = useState({
    rep_id: '',
    log_date: '',
    closes_count: '',
    revenue_value: '',
    hours_worked: '',
  })

  const language = getLanguage(profile?.language)
  const t = getText(language)

  const loadPage = useCallback(async () => {
    setLoading(true)
    setStatusMessage('')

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

    if (currentProfile.role !== 'rep') {
      let repsQuery = supabase
        .from('profiles')
        .select('id, full_name, team')
        .neq('role', 'admin')
        .order('full_name', { ascending: true })

      if (currentProfile.role === 'manager') {
        repsQuery = repsQuery.eq('team', currentProfile.team)
      }

      const { data: repsData } = await repsQuery
      setReps((repsData ?? []) as RepOption[])
    }

    let query = supabase
      .from('sales_logs')
      .select(`
        id, rep_id, log_date, closes_count, revenue_value, hours_worked,
        created_at, updated_at, updated_by, is_deleted, deleted_at, deleted_by,
        profiles!sales_logs_rep_id_fkey ( full_name, team, role )
      `)
      .eq('is_deleted', false)
      .order('log_date', { ascending: false })
      .order('created_at', { ascending: false })

    if (currentProfile.role === 'rep') {
      query = query.eq('rep_id', user.id)
    }

    const { data, error } = await query
    if (error) { setRows([]); setLoading(false); return }

    let nextRows = ((data ?? []) as unknown as ShiftRow[])
    if (currentProfile.role === 'manager') {
      nextRows = nextRows.filter((row) => row.profiles?.team === currentProfile.team)
    }

    setRows(nextRows)
    setLoading(false)
  }, [router])

  useEffect(() => { loadPage() }, [loadPage])

  const teams = useMemo(() => {
    const uniqueTeams = Array.from(new Set(rows.map((r) => r.profiles?.team).filter(Boolean))) as string[]
    return uniqueTeams.sort()
  }, [rows])

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      const repName = row.profiles?.full_name?.toLowerCase() ?? ''
      const team = row.profiles?.team ?? ''
      const term = searchTerm.trim().toLowerCase()
      const matchesSearch =
        term === '' || repName.includes(term) || row.log_date.includes(term) ||
        String(row.closes_count).includes(term) || String(row.revenue_value).includes(term)
      const matchesTeam =
        profile?.role === 'rep' || profile?.role === 'manager'
          ? true
          : teamFilter === 'all' || team === teamFilter
      return matchesSearch && matchesTeam
    })
  }, [rows, searchTerm, teamFilter, profile])

  const canModifyRow = (row: ShiftRow) => {
    if (!profile) return false
    if (profile.role === 'admin') return true
    if (profile.role === 'manager') return row.profiles?.team === profile.team
    return row.rep_id === profile.id
  }

  const startEditing = (row: ShiftRow) => {
    if (!canModifyRow(row)) { setStatusMessage(t.history.noPermissionEdit); return }
    setEditingId(row.id)
    setEditForm({
      rep_id: row.rep_id,
      log_date: row.log_date,
      closes_count: String(row.closes_count),
      revenue_value: String(row.revenue_value),
      hours_worked: String(row.hours_worked),
    })
    setStatusMessage('')
  }

  const cancelEditing = () => {
    setEditingId(null)
    setEditForm({ rep_id: '', log_date: '', closes_count: '', revenue_value: '', hours_worked: '' })
  }

  const saveEdit = async (row: ShiftRow) => {
    if (!profile || !canModifyRow(row)) { setStatusMessage(t.history.noPermissionEdit); return }

    setSavingId(row.id)
    setStatusMessage('')

    const { user } = await getCurrentUser()
    if (!user) { router.push('/login'); return }

    const { error } = await supabase
      .from('sales_logs')
      .update({
        rep_id: editForm.rep_id,
        log_date: editForm.log_date,
        closes_count: Number(editForm.closes_count),
        revenue_value: Number(editForm.revenue_value),
        hours_worked: Number(editForm.hours_worked),
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq('id', row.id)

    if (error) {
      setStatusMessage(`Error: ${error.message}`)
      setSavingId(null)
      return
    }

    setStatusMessage(t.history.updatedSuccess)
    setSavingId(null)
    setEditingId(null)
    await loadPage()
  }

  const softDelete = async (row: ShiftRow) => {
    if (!profile || !canModifyRow(row)) { setStatusMessage(t.history.noPermissionDelete); return }
    const confirmed = window.confirm(t.history.confirmDelete)
    if (!confirmed) return

    const { user } = await getCurrentUser()
    if (!user) { router.push('/login'); return }

    setSavingId(row.id)
    setStatusMessage('')

    const { error } = await supabase
      .from('sales_logs')
      .update({ is_deleted: true, deleted_at: new Date().toISOString(), deleted_by: user.id })
      .eq('id', row.id)

    if (error) { setStatusMessage(`Error: ${error.message}`); setSavingId(null); return }

    setStatusMessage(t.history.deletedSuccess)
    setSavingId(null)
    await loadPage()
  }

  const subtitle = profile
    ? profile.role === 'admin'
      ? t.history.adminSubtitle
      : profile.role === 'manager'
      ? interpolate(t.history.managerSubtitle, { team: profile.team })
      : t.history.repSubtitle
    : t.history.fallback

  const isElevated = profile?.role === 'admin' || profile?.role === 'manager'

  return (
    <main className="min-h-screen bg-gray-50 text-black">
      <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-6xl md:px-6 md:py-8">
        <div className="sticky top-14 z-20 -mx-4 mb-4 border-b border-gray-200 bg-gray-50/95 px-4 pb-4 pt-2 backdrop-blur md:static md:mx-0 md:border-none md:bg-transparent md:px-0 md:pb-0 md:pt-0">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <h1 className="text-2xl font-bold md:text-3xl">{t.history.title}</h1>
              <p className="mt-1 text-sm text-gray-600">{subtitle}</p>
            </div>
            <div className="grid grid-cols-2 gap-2 md:flex">
              <Link href="/" className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium">{t.common.dashboard}</Link>
              <Link href="/settings" className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium">{t.common.settings}</Link>
              <Link href="/log-shift" className="flex h-11 items-center justify-center rounded-xl bg-[#C8102E] px-4 text-sm font-medium text-white">{t.common.logShift}</Link>
            </div>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <input
              type="text"
              placeholder={t.history.searchPlaceholder}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-11 rounded-xl border border-gray-300 bg-white px-4 text-sm"
            />
            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="h-11 rounded-xl border border-gray-300 bg-white px-4 text-sm"
              disabled={profile?.role === 'rep' || profile?.role === 'manager'}
            >
              <option value="all">{t.history.allTeams}</option>
              {teams.map((team) => (
                <option key={team} value={team}>{t.common.team} {team}</option>
              ))}
            </select>
            <button onClick={loadPage} className="h-11 rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium">
              {t.common.refresh}
            </button>
          </div>
        </div>

        {statusMessage && (
          <div className="mb-4 rounded-xl border bg-white p-3 text-sm text-gray-700">{statusMessage}</div>
        )}

        {loading && (
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-600">{t.history.loading}</div>
        )}

        {!loading && filteredRows.length === 0 && (
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-700">{t.history.noRows}</div>
        )}

        {!loading && filteredRows.length > 0 && (
          <div className="space-y-4">
            {filteredRows.map((row) => {
              const isEditing = editingId === row.id
              const isSaving = savingId === row.id
              const canModify = canModifyRow(row)

              return (
                <div key={row.id} className="rounded-2xl border bg-white p-4 shadow-sm md:p-5">
                  {!isEditing ? (
                    <>
                      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-lg font-semibold">
                              {row.profiles?.full_name ?? t.history.unknownRep}
                            </h2>
                            <span className="rounded-full border border-gray-200 px-2 py-1 text-xs text-gray-600">
                              {t.common.team} {row.profiles?.team ?? '-'}
                            </span>
                            {row.updated_at && (
                              <span className="rounded-full border border-orange-200 bg-orange-50 px-2 py-1 text-xs font-medium text-orange-700">
                                {t.history.edited}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-gray-500">
                            {t.history.shiftDate}: {formatDate(row.log_date, language)}
                          </p>
                          <p className="mt-1 text-xs text-gray-400">
                            {t.history.created}: {formatDateTime(row.created_at, language)}
                          </p>
                          {row.updated_at && (
                            <p className="mt-1 text-xs text-gray-400">
                              {t.history.lastEdited}: {formatDateTime(row.updated_at, language)}
                            </p>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => startEditing(row)}
                            disabled={!canModify}
                            className="h-10 rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium disabled:opacity-40"
                          >
                            {t.history.edit}
                          </button>
                          <button
                            onClick={() => softDelete(row)}
                            disabled={!canModify || isSaving}
                            className="h-10 rounded-xl border border-red-200 bg-red-50 px-4 text-sm font-medium text-red-700 disabled:opacity-40"
                          >
                            {isSaving ? t.history.deleting : t.history.delete}
                          </button>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                        <div className="rounded-xl bg-gray-50 p-3">
                          <p className="text-[11px] uppercase tracking-wide text-gray-500">{t.common.revenue}</p>
                          <p className="mt-1 text-base font-semibold">{formatCurrency(row.revenue_value, language)}</p>
                        </div>
                        <div className="rounded-xl bg-gray-50 p-3">
                          <p className="text-[11px] uppercase tracking-wide text-gray-500">{t.common.closes}</p>
                          <p className="mt-1 text-base font-semibold">{row.closes_count}</p>
                        </div>
                        <div className="rounded-xl bg-gray-50 p-3">
                          <p className="text-[11px] uppercase tracking-wide text-gray-500">{t.common.hours}</p>
                          <p className="mt-1 text-base font-semibold">{row.hours_worked}</p>
                        </div>
                        <div className="rounded-xl bg-gray-50 p-3">
                          <p className="text-[11px] uppercase tracking-wide text-gray-500">{t.history.revPerHour}</p>
                          <p className="mt-1 text-base font-semibold">
                            {formatCurrency(row.hours_worked > 0 ? row.revenue_value / row.hours_worked : 0, language)}
                          </p>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div>
                      <div className="mb-4">
                        <h2 className="text-lg font-semibold">
                          {t.history.editShift} — {row.profiles?.full_name ?? t.history.unknownRep}
                        </h2>
                        <p className="mt-1 text-sm text-gray-500">{t.history.updateBelow}</p>
                      </div>

                      <div className="grid gap-3 md:grid-cols-2">
                        {isElevated && reps.length > 0 && (
                          <div className="md:col-span-2">
                            <label className="mb-2 block text-sm font-medium">
                              {language === 'fr' ? 'Représentant' : 'Rep'}
                            </label>
                            <select
                              value={editForm.rep_id}
                              onChange={(e) => setEditForm((prev) => ({ ...prev, rep_id: e.target.value }))}
                              className="h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-sm"
                            >
                              {reps.map((rep) => (
                                <option key={rep.id} value={rep.id}>
                                  {rep.full_name} — {rep.team}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div>
                          <label className="mb-2 block text-sm font-medium">{t.history.date}</label>
                          <input
                            type="date"
                            value={editForm.log_date}
                            onChange={(e) => setEditForm((prev) => ({ ...prev, log_date: e.target.value }))}
                            className="h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-sm"
                          />
                        </div>

                        <div>
                          <label className="mb-2 block text-sm font-medium">{t.common.closes}</label>
                          <input
                            type="number"
                            value={editForm.closes_count}
                            onChange={(e) => setEditForm((prev) => ({ ...prev, closes_count: e.target.value }))}
                            className="h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-sm"
                          />
                        </div>

                        <div>
                          <label className="mb-2 block text-sm font-medium">{t.common.revenue}</label>
                          <input
                            type="number"
                            value={editForm.revenue_value}
                            onChange={(e) => setEditForm((prev) => ({ ...prev, revenue_value: e.target.value }))}
                            className="h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-sm"
                          />
                        </div>

                        <div>
                          <label className="mb-2 block text-sm font-medium">{t.common.hours}</label>
                          <input
                            type="number"
                            value={editForm.hours_worked}
                            onChange={(e) => setEditForm((prev) => ({ ...prev, hours_worked: e.target.value }))}
                            className="h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-sm"
                          />
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          onClick={() => saveEdit(row)}
                          disabled={isSaving}
                          className="h-11 rounded-xl bg-[#C8102E] px-4 text-sm font-medium text-white disabled:opacity-60"
                        >
                          {isSaving ? t.history.saving : t.history.saveChanges}
                        </button>
                        <button
                          onClick={cancelEditing}
                          className="h-11 rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
                        >
                          {t.common.cancel}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </main>
  )
}
