'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { signIn, getCurrentUser } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { AppLanguage, getText } from '../../lib/i18n'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [language, setLanguage] = useState<AppLanguage>('en')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const t = getText(language)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setMessage('')

    try {
      const { error } = await signIn(email, password)

      if (error) {
        setMessage(error.message)
        setLoading(false)
        return
      }

      const { user } = await getCurrentUser()

      if (user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('language')
          .eq('id', user.id)
          .single()

        if (!profile?.language) {
          await supabase.from('profiles').update({ language }).eq('id', user.id)
        }
      }

      setLoading(false)
      router.push('/')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Login failed.')
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-black px-4 py-12">
      {/* Logo */}
      <div className="mb-8 flex flex-col items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/wcg-logo.png" alt="WCG" className="h-24 w-24 object-contain" />
        <div className="text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#C8102E]">
            Sales Tracker
          </p>
        </div>
      </div>

      {/* Card */}
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur-sm">
        <h1 className="mb-1 text-xl font-bold text-white">{t.login.title}</h1>
        <p className="mb-6 text-sm text-gray-400">{t.login.subtitle}</p>

        <form onSubmit={handleLogin} className="grid gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-400">
              {t.login.chooseLanguage}
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as AppLanguage)}
              className="h-11 w-full rounded-xl border border-white/10 bg-white/10 px-4 text-sm text-white outline-none focus:border-[#C8102E]"
            >
              <option value="en" className="bg-black">{t.common.english}</option>
              <option value="fr" className="bg-black">{t.common.french}</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-400">
              {t.login.email}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/10 bg-white/10 px-4 text-sm text-white placeholder-gray-500 outline-none focus:border-[#C8102E]"
              placeholder="you@example.com"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-400">
              {t.login.password}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/10 bg-white/10 px-4 text-sm text-white placeholder-gray-500 outline-none focus:border-[#C8102E]"
              placeholder="••••••••"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-1 h-12 w-full rounded-xl bg-[#C8102E] text-sm font-bold tracking-wide text-white transition-opacity disabled:opacity-60 hover:bg-[#A00D24]"
          >
            {loading ? t.login.signingIn : t.login.signIn}
          </button>

          {message && (
            <p className="rounded-xl border border-red-900 bg-red-950/50 px-3 py-2 text-center text-sm text-red-400">
              {message}
            </p>
          )}
        </form>
      </div>

      <p className="mt-6 text-xs text-gray-600">© WCG — Confidential</p>
    </main>
  )
}
