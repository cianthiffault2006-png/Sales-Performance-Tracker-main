'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '../../lib/supabase'
import { getCurrentUser, signOut } from '../../lib/auth'
import { AppLanguage, getLanguage, getText } from '../../lib/i18n'

type Profile = {
  id: string
  full_name: string
  email: string
  role: 'rep' | 'manager' | 'admin'
  team: string
  language: AppLanguage
}

export default function SettingsPage() {
  const router = useRouter()

  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [statusMessage, setStatusMessage] = useState('')
  const [languageValue, setLanguageValue] = useState<AppLanguage>('en')

  const [passwordForm, setPasswordForm] = useState({
    newPassword: '',
    confirmPassword: '',
  })
  const [savingPassword, setSavingPassword] = useState(false)
  const [savingLanguage, setSavingLanguage] = useState(false)

  const language = getLanguage(profile?.language)
  const t = getText(language)

  useEffect(() => {
    const loadPage = async () => {
      setLoading(true)
      setStatusMessage('')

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
        console.error('Profile load error:', profileError)
        setLoading(false)
        return
      }

      const nextProfile = {
        ...profileData,
        language: getLanguage(profileData.language),
      } as Profile

      setProfile(nextProfile)
      setLanguageValue(nextProfile.language)
      setLoading(false)
    }

    loadPage()
  }, [router])

  const handlePasswordChange = async () => {
    setStatusMessage('')

    const trimmedPassword = passwordForm.newPassword.trim()
    const trimmedConfirm = passwordForm.confirmPassword.trim()

    if (trimmedPassword.length < 6) {
      setStatusMessage(t.settings.passwordTooShort)
      return
    }

    if (trimmedPassword !== trimmedConfirm) {
      setStatusMessage(t.settings.passwordMismatch)
      return
    }

    setSavingPassword(true)

    const { error } = await supabase.auth.updateUser({
      password: trimmedPassword,
    })

    if (error) {
      setStatusMessage(`Error: ${error.message}`)
      setSavingPassword(false)
      return
    }

    setPasswordForm({
      newPassword: '',
      confirmPassword: '',
    })
    setSavingPassword(false)
    setStatusMessage(t.settings.passwordUpdated)
  }

  const handleLanguageSave = async () => {
    if (!profile) return

    setSavingLanguage(true)
    setStatusMessage('')

    const { error } = await supabase
      .from('profiles')
      .update({ language: languageValue })
      .eq('id', profile.id)

    if (error) {
      setStatusMessage(`Error: ${error.message}`)
      setSavingLanguage(false)
      return
    }

    setProfile((prev) => (prev ? { ...prev, language: languageValue } : prev))
    setSavingLanguage(false)
    setStatusMessage(getText(languageValue).settings.languageUpdated)
  }

  const handleSignOut = async () => {
    await signOut()
    router.push('/login')
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-gray-50 text-black">
        <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-5xl md:px-6 md:py-8">
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-600">
            {t.common.loading}
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gray-50 text-black">
      <div className="mx-auto w-full max-w-md px-4 py-4 md:max-w-5xl md:px-6 md:py-8">
        <div className="sticky top-14 z-20 -mx-4 mb-4 border-b border-gray-200 bg-gray-50/95 px-4 pb-4 pt-2 backdrop-blur md:static md:mx-0 md:mb-8 md:border-none md:bg-transparent md:px-0 md:pb-0 md:pt-0">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <h1 className="text-2xl font-bold md:text-3xl">{t.settings.title}</h1>
              <p className="mt-1 text-sm text-gray-600">
                {profile
                  ? `${profile.full_name} · ${profile.role} · ${t.common.team} ${profile.team}`
                  : t.settings.fallback}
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
                href="/stats"
                className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                {t.common.stats}
              </Link>
              <Link
                href="/history"
                className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                {t.common.history}
              </Link>
              <Link
                href="/log-shift"
                className="flex h-11 items-center justify-center rounded-xl bg-[#C8102E] px-4 text-sm font-medium text-white"
              >
                {t.common.logShift}
              </Link>
            </div>
          </div>
        </div>

        {statusMessage && (
          <div className="mb-4 rounded-xl border bg-white p-3 text-sm text-gray-700">
            {statusMessage}
          </div>
        )}

        <div className="space-y-6">
          <section className="rounded-2xl border bg-white p-4 shadow-sm md:p-5">
            <h2 className="text-lg font-semibold">{t.settings.account}</h2>
            <p className="mt-1 text-sm text-gray-500">{t.settings.accountSubtitle}</p>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl bg-gray-50 p-3">
                <p className="text-[11px] uppercase tracking-wide text-gray-500">{t.settings.fullName}</p>
                <p className="mt-1 text-sm font-semibold">{profile?.full_name ?? '-'}</p>
              </div>
              <div className="rounded-xl bg-gray-50 p-3">
                <p className="text-[11px] uppercase tracking-wide text-gray-500">{t.settings.email}</p>
                <p className="mt-1 break-all text-sm font-semibold">{profile?.email ?? '-'}</p>
              </div>
              <div className="rounded-xl bg-gray-50 p-3">
                <p className="text-[11px] uppercase tracking-wide text-gray-500">{t.settings.role}</p>
                <p className="mt-1 text-sm font-semibold capitalize">{profile?.role ?? '-'}</p>
              </div>
              <div className="rounded-xl bg-gray-50 p-3">
                <p className="text-[11px] uppercase tracking-wide text-gray-500">{t.settings.team}</p>
                <p className="mt-1 text-sm font-semibold">{profile?.team ?? '-'}</p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border bg-white p-4 shadow-sm md:p-5">
            <h2 className="text-lg font-semibold">{t.settings.language}</h2>
            <p className="mt-1 text-sm text-gray-500">{t.settings.languageSubtitle}</p>

            <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto]">
              <select
                value={languageValue}
                onChange={(e) => setLanguageValue(e.target.value as AppLanguage)}
                className="h-11 rounded-xl border border-gray-300 bg-white px-4 text-sm"
              >
                <option value="en">{t.common.english}</option>
                <option value="fr">{t.common.french}</option>
              </select>

              <button
                onClick={handleLanguageSave}
                disabled={savingLanguage}
                className="h-11 rounded-xl bg-[#C8102E] px-4 text-sm font-medium text-white disabled:opacity-60"
              >
                {savingLanguage ? t.settings.passwordSaving : t.settings.applyLanguage}
              </button>
            </div>
          </section>

          <section className="rounded-2xl border bg-white p-4 shadow-sm md:p-5">
            <h2 className="text-lg font-semibold">{t.settings.changePassword}</h2>
            <p className="mt-1 text-sm text-gray-500">{t.settings.changePasswordSubtitle}</p>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium">{t.settings.newPassword}</label>
                <input
                  type="password"
                  value={passwordForm.newPassword}
                  onChange={(e) => setPasswordForm((prev) => ({ ...prev, newPassword: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-sm"
                  placeholder={t.settings.enterNewPassword}
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">{t.settings.confirmNewPassword}</label>
                <input
                  type="password"
                  value={passwordForm.confirmPassword}
                  onChange={(e) => setPasswordForm((prev) => ({ ...prev, confirmPassword: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-sm"
                  placeholder={t.settings.confirmPasswordPlaceholder}
                />
              </div>
            </div>

            <div className="mt-4">
              <button
                onClick={handlePasswordChange}
                disabled={savingPassword}
                className="h-11 rounded-xl bg-[#C8102E] px-4 text-sm font-medium text-white disabled:opacity-60"
              >
                {savingPassword ? t.settings.passwordSaving : t.settings.updatePassword}
              </button>
            </div>
          </section>

          {(profile?.role === 'manager' || profile?.role === 'admin') && (
            <section className="rounded-2xl border bg-white p-4 shadow-sm md:p-5">
              <h2 className="text-lg font-semibold">{t.settings.management}</h2>
              <p className="mt-1 text-sm text-gray-500">{t.settings.managementSubtitle}</p>

              <div className="mt-4 flex flex-wrap gap-3">
                <Link
                  href="/targets"
                  className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
                >
                  {t.targets.title}
                </Link>
              </div>
            </section>
          )}

          {profile?.role === 'admin' && (
            <section className="rounded-2xl border bg-white p-4 shadow-sm md:p-5">
              <h2 className="text-lg font-semibold">
                {t.settings.userManagement ?? 'User Management'}
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                {t.settings.userManagementSubtitle ?? 'Create users, change roles, reset passwords, and delete accounts.'}
              </p>

              <div className="mt-4">
                <Link
                  href="/admin/users"
                  className="flex h-11 w-full items-center justify-center rounded-xl bg-[#C8102E] px-4 text-sm font-medium text-white md:w-fit"
                >
                  {t.settings.openUserManagement ?? 'Open User Management'}
                </Link>
              </div>
            </section>
          )}

          <section className="rounded-2xl border bg-white p-4 shadow-sm md:p-5">
            <h2 className="text-lg font-semibold">{t.settings.emailAutomation}</h2>
            <p className="mt-1 text-sm text-gray-500">{t.settings.emailAutomationSubtitle}</p>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                <p className="text-sm font-medium">{t.settings.emailUses}</p>
                <p className="mt-2 text-sm text-gray-600">{t.settings.emailUsesText}</p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                <p className="text-sm font-medium">{t.settings.emailStatus}</p>
                <p className="mt-2 text-sm text-gray-600">{t.settings.emailStatusText}</p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border bg-white p-4 shadow-sm md:p-5">
            <h2 className="text-lg font-semibold">{t.settings.session}</h2>
            <p className="mt-1 text-sm text-gray-500">{t.settings.sessionSubtitle}</p>

            <div className="mt-4">
              <button
                onClick={handleSignOut}
                className="h-11 rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                {t.common.signOut}
              </button>
            </div>
          </section>
        </div>
      </div>
    </main>
  )
}