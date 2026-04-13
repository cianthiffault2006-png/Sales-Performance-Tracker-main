'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '../../../lib/supabase'
import { getCurrentUser } from '../../../lib/auth'
import { AppLanguage, getLanguage, getText } from '../../../lib/i18n'

type Profile = {
  id: string
  full_name: string
  email: string
  role: 'rep' | 'manager' | 'admin'
  team: 'MTL' | 'QC' | 'Gatineau'
  language: AppLanguage
}

type UserRow = {
  id: string
  full_name: string
  email: string
  role: 'rep' | 'manager' | 'admin'
  team: 'MTL' | 'QC' | 'Gatineau'
  language: AppLanguage
  is_hidden: boolean
}

type NewUserForm = {
  full_name: string
  email: string
  role: 'rep' | 'manager' | 'admin'
  team: 'MTL' | 'QC' | 'Gatineau'
  language: AppLanguage
  password: string
}

const DEFAULT_NEW_USER: NewUserForm = {
  full_name: '',
  email: '',
  role: 'rep',
  team: 'QC',
  language: 'en',
  password: 'Temp123!',
}

function getRoleOrder(role: UserRow['role']) {
  if (role === 'admin') return 0
  if (role === 'manager') return 1
  return 2
}

export default function AdminUsersPage() {
  const router = useRouter()

  const [profile, setProfile] = useState<Profile | null>(null)
  const [language, setLanguage] = useState<AppLanguage>('en')
  const [users, setUsers] = useState<UserRow[]>([])
  const [loading, setLoading] = useState(true)
  const [savingIds, setSavingIds] = useState<string[]>([])
  const [resettingIds, setResettingIds] = useState<string[]>([])
  const [deletingIds, setDeletingIds] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')
  const [newUser, setNewUser] = useState<NewUserForm>(DEFAULT_NEW_USER)

  const t = getText(language)

  const loadPage = useCallback(async () => {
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
      router.push('/')
      return
    }

    const currentProfile = {
      ...profileData,
      language: getLanguage(profileData.language),
    } as Profile

    if (currentProfile.role !== 'admin') {
      router.push('/')
      return
    }

    setProfile(currentProfile)
    setLanguage(currentProfile.language)

    const { data: usersData, error: usersError } = await supabase
      .from('profiles')
      .select('id, full_name, email, role, team, language, is_hidden')
      .order('full_name', { ascending: true })

    if (usersError || !usersData) {
      setUsers([])
      setLoading(false)
      return
    }

    const nextUsers = (usersData as UserRow[]).map((row) => ({
      ...row,
      language: getLanguage(row.language),
      is_hidden: row.is_hidden ?? false,
    }))

    nextUsers.sort((a, b) => {
      const roleDiff = getRoleOrder(a.role) - getRoleOrder(b.role)
      if (roleDiff !== 0) return roleDiff
      return a.full_name.localeCompare(b.full_name)
    })

    setUsers(nextUsers)
    setLoading(false)
  }, [router])

  useEffect(() => {
    loadPage()
  }, [loadPage])

  const visibleUsers = useMemo(() => {
    const normalized = search.trim().toLowerCase()

    if (!normalized) return users

    return users.filter((user) => {
      return (
        user.full_name.toLowerCase().includes(normalized) ||
        user.email.toLowerCase().includes(normalized) ||
        user.role.toLowerCase().includes(normalized) ||
        user.team.toLowerCase().includes(normalized)
      )
    })
  }, [users, search])

  const getAccessToken = async () => {
    const { data, error } = await supabase.auth.getSession()

    if (error || !data.session?.access_token) {
      throw new Error(t.adminUsers?.errors?.noSession ?? 'You are not signed in.')
    }

    return data.session.access_token
  }

  const callAdminApi = async (path: string, body: Record<string, unknown>) => {
    const token = await getAccessToken()

    const response = await fetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    })

    const json = await response.json()

    if (!response.ok) {
      throw new Error(json.error || t.adminUsers?.errors?.requestFailed || 'Request failed.')
    }

    return json
  }

  const handleCreate = async () => {
    try {
      setCreating(true)

      await callAdminApi('/api/admin/users/create', newUser)

      setNewUser(DEFAULT_NEW_USER)
      await loadPage()
      alert(t.adminUsers?.success?.userCreated ?? 'User created successfully.')
    } catch (error) {
      alert(error instanceof Error ? error.message : t.adminUsers?.errors?.requestFailed || 'Request failed.')
    } finally {
      setCreating(false)
    }
  }

  const handleRowChange = (id: string, field: keyof UserRow, value: string) => {
    setUsers((current) =>
      current.map((user) =>
        user.id === id
          ? {
              ...user,
              [field]: value,
            }
          : user
      )
    )
  }

  const handleSaveRow = async (user: UserRow) => {
    try {
      setSavingIds((current) => [...current, user.id])

      await callAdminApi('/api/admin/users/update', {
        userId: user.id,
        full_name: user.full_name,
        role: user.role,
        team: user.team,
        language: user.language,
      })

      await loadPage()
      alert(t.adminUsers?.success?.userUpdated ?? 'User updated successfully.')
    } catch (error) {
      alert(error instanceof Error ? error.message : t.adminUsers?.errors?.requestFailed || 'Request failed.')
    } finally {
      setSavingIds((current) => current.filter((id) => id !== user.id))
    }
  }

  const handleResetPassword = async (user: UserRow) => {
    const nextPassword = window.prompt(
      t.adminUsers?.resetPasswordPrompt ?? 'Enter a new temporary password for this user.',
      'Temp123!'
    )

    if (!nextPassword) return

    try {
      setResettingIds((current) => [...current, user.id])

      await callAdminApi('/api/admin/users/reset-password', {
        userId: user.id,
        password: nextPassword,
      })

      alert(t.adminUsers?.success?.passwordReset ?? 'Password reset successfully.')
    } catch (error) {
      alert(error instanceof Error ? error.message : t.adminUsers?.errors?.requestFailed || 'Request failed.')
    } finally {
      setResettingIds((current) => current.filter((id) => id !== user.id))
    }
  }

  const handleToggleVisibility = async (user: UserRow) => {
    const next = !user.is_hidden
    const label = next
      ? (language === 'fr' ? 'Masquer' : 'Hide')
      : (language === 'fr' ? 'Afficher' : 'Show')

    if (!window.confirm(`${label} ${user.full_name}?`)) return

    try {
      setSavingIds((current) => [...current, user.id])
      const { error } = await supabase
        .from('profiles')
        .update({ is_hidden: next })
        .eq('id', user.id)

      if (error) throw new Error(error.message)
      await loadPage()
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Request failed.')
    } finally {
      setSavingIds((current) => current.filter((id) => id !== user.id))
    }
  }

  const handleDeleteUser = async (user: UserRow) => {
    // Prevent admins from accidentally deleting their own account.
    if (profile && user.id === profile.id) {
      alert('You cannot delete your own account.')
      return
    }

    if (
      !window.confirm(
        (t.adminUsers?.confirmDelete ?? 'Delete {{name}} permanently?').replace('{{name}}', user.full_name)
      )
    ) {
      return
    }

    try {
      setDeletingIds((current) => [...current, user.id])

      await callAdminApi('/api/admin/users/delete', {
        userId: user.id,
      })

      await loadPage()
      alert(t.adminUsers?.success?.userDeleted ?? 'User deleted successfully.')
    } catch (error) {
      alert(error instanceof Error ? error.message : t.adminUsers?.errors?.requestFailed || 'Request failed.')
    } finally {
      setDeletingIds((current) => current.filter((id) => id !== user.id))
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-gray-50 text-black">
        <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-7xl md:px-6 md:py-8">
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-600">
            {t.common.loading}
          </div>
        </div>
      </main>
    )
  }

  if (!profile || profile.role !== 'admin') {
    return null
  }

  return (
    <main className="min-h-screen bg-gray-50 text-black">
      <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-7xl md:px-6 md:py-8">
        <div className="sticky top-0 z-20 -mx-4 mb-4 border-b border-gray-200 bg-gray-50/95 px-4 pb-4 pt-2 backdrop-blur md:static md:mx-0 md:mb-8 md:border-none md:bg-transparent md:px-0 md:pb-0 md:pt-0">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <h1 className="text-2xl font-bold md:text-3xl">
                {t.adminUsers?.title ?? 'User Management'}
              </h1>
              <p className="mt-1 text-sm text-gray-600">
                {t.adminUsers?.subtitle ?? 'Create users, change roles, reset passwords, and delete accounts.'}
              </p>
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
            </div>
          </div>
        </div>

        <div className="mb-6 rounded-2xl border bg-white p-4 shadow-sm md:p-6">
          <h2 className="text-lg font-semibold">
            {t.adminUsers?.createTitle ?? 'Create User'}
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            {t.adminUsers?.createSubtitle ?? 'Add a new rep, manager, or admin.'}
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            <input
              value={newUser.full_name}
              onChange={(e) => setNewUser((current) => ({ ...current, full_name: e.target.value }))}
              placeholder={t.adminUsers?.fields?.fullName ?? 'Full Name'}
              className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm outline-none"
            />

            <input
              value={newUser.email}
              onChange={(e) => setNewUser((current) => ({ ...current, email: e.target.value }))}
              placeholder={t.adminUsers?.fields?.email ?? 'Email'}
              className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm outline-none"
            />

            <input
              value={newUser.password}
              onChange={(e) => setNewUser((current) => ({ ...current, password: e.target.value }))}
              placeholder={t.adminUsers?.fields?.tempPassword ?? 'Temporary Password'}
              className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm outline-none"
            />

            <select
              value={newUser.role}
              onChange={(e) =>
                setNewUser((current) => ({
                  ...current,
                  role: e.target.value as NewUserForm['role'],
                }))
              }
              className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm outline-none"
            >
              <option value="rep">{t.adminUsers?.roles?.rep ?? 'Rep'}</option>
              <option value="manager">{t.adminUsers?.roles?.manager ?? 'Manager'}</option>
              <option value="admin">{t.adminUsers?.roles?.admin ?? 'Admin'}</option>
            </select>

            <select
              value={newUser.team}
              onChange={(e) =>
                setNewUser((current) => ({
                  ...current,
                  team: e.target.value as NewUserForm['team'],
                }))
              }
              className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm outline-none"
            >
              <option value="QC">QC</option>
              <option value="MTL">MTL</option>
              <option value="Gatineau">Gatineau</option>
            </select>

            <select
              value={newUser.language}
              onChange={(e) =>
                setNewUser((current) => ({
                  ...current,
                  language: e.target.value as AppLanguage,
                }))
              }
              className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm outline-none"
            >
              <option value="en">{t.common.english}</option>
              <option value="fr">{t.common.french}</option>
            </select>
          </div>

          <button
            onClick={handleCreate}
            disabled={creating}
            className="mt-4 flex h-11 items-center justify-center rounded-xl bg-black px-4 text-sm font-medium text-white"
          >
            {creating ? t.adminUsers?.creating ?? 'Creating...' : t.adminUsers?.createUser ?? 'Create User'}
          </button>
        </div>

        <div className="mb-4">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.adminUsers?.searchPlaceholder ?? 'Search name, email, role, or team...'}
            className="w-full rounded-2xl border border-gray-300 bg-white px-4 py-3 text-sm outline-none"
          />
        </div>

        {visibleUsers.length === 0 ? (
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-600">
            {t.adminUsers?.noUsers ?? 'No users found.'}
          </div>
        ) : (
          <div className="space-y-4">
            {visibleUsers.map((user) => {
              const isSaving = savingIds.includes(user.id)
              const isResetting = resettingIds.includes(user.id)
              const isDeleting = deletingIds.includes(user.id)
              const isSelf = profile?.id === user.id

              return (
                <div
                  key={user.id}
                  className="rounded-2xl border bg-white p-4 shadow-sm md:p-6"
                >
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
                    <input
                      value={user.full_name}
                      onChange={(e) => handleRowChange(user.id, 'full_name', e.target.value)}
                      className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm outline-none"
                    />

                    <input
                      value={user.email}
                      disabled
                      className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-500 outline-none"
                    />

                    <select
                      value={user.role}
                      onChange={(e) => handleRowChange(user.id, 'role', e.target.value)}
                      className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm outline-none"
                    >
                      <option value="rep">{t.adminUsers?.roles?.rep ?? 'Rep'}</option>
                      <option value="manager">{t.adminUsers?.roles?.manager ?? 'Manager'}</option>
                      <option value="admin">{t.adminUsers?.roles?.admin ?? 'Admin'}</option>
                    </select>

                    <select
                      value={user.team}
                      onChange={(e) => handleRowChange(user.id, 'team', e.target.value)}
                      className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm outline-none"
                    >
                      <option value="QC">QC</option>
                      <option value="MTL">MTL</option>
                      <option value="Gatineau">Gatineau</option>
                    </select>

                    <select
                      value={user.language}
                      onChange={(e) => handleRowChange(user.id, 'language', e.target.value)}
                      className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm outline-none"
                    >
                      <option value="en">{t.common.english}</option>
                      <option value="fr">{t.common.french}</option>
                    </select>
                  </div>

                  <div className="mt-4 flex flex-col gap-2 md:flex-row">
                    <button
                      onClick={() => handleSaveRow(user)}
                      disabled={isSaving}
                      className="flex h-11 items-center justify-center rounded-xl bg-black px-4 text-sm font-medium text-white"
                    >
                      {isSaving ? t.adminUsers?.saving ?? 'Saving...' : t.adminUsers?.saveChanges ?? 'Save Changes'}
                    </button>

                    <button
                      onClick={() => handleResetPassword(user)}
                      disabled={isResetting}
                      className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
                    >
                      {isResetting ? t.adminUsers?.resetting ?? 'Resetting...' : t.adminUsers?.resetPassword ?? 'Reset Password'}
                    </button>

                    <button
                      onClick={() => handleToggleVisibility(user)}
                      disabled={isSaving}
                      title={user.is_hidden
                        ? (language === 'fr' ? 'Afficher sur le classement' : 'Show on leaderboard')
                        : (language === 'fr' ? 'Masquer du classement' : 'Hide from leaderboard')}
                      className={`flex h-11 items-center justify-center rounded-xl border px-4 text-sm font-medium ${
                        user.is_hidden
                          ? 'border-gray-300 bg-white text-gray-700'
                          : 'border-gray-300 bg-gray-100 text-gray-500'
                      }`}
                    >
                      {user.is_hidden
                        ? (language === 'fr' ? '👁 Afficher' : '👁 Show')
                        : (language === 'fr' ? '🙈 Masquer' : '🙈 Hide')}
                    </button>

                    <button
                      onClick={() => handleDeleteUser(user)}
                      disabled={isDeleting || isSelf}
                      title={isSelf ? 'You cannot delete your own account.' : undefined}
                      className="flex h-11 items-center justify-center rounded-xl border border-red-300 bg-red-50 px-4 text-sm font-medium text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {isDeleting ? t.adminUsers?.deleting ?? 'Deleting...' : t.adminUsers?.deleteUser ?? 'Delete User'}
                    </button>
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