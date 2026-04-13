import { NextRequest, NextResponse } from 'next/server'
import { requireAdminUser, supabaseAdmin } from '../../../../../lib/server-admin'

const VALID_ROLES = ['rep', 'manager', 'admin'] as const
const VALID_TEAMS = ['MTL', 'QC', 'Gatineau'] as const
const VALID_LANGUAGES = ['en', 'fr'] as const

export async function POST(request: NextRequest) {
  const auth = await requireAdminUser(request)

  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const body = await request.json()

  const full_name = String(body.full_name ?? '').trim()
  const email = String(body.email ?? '').trim().toLowerCase()
  const role = String(body.role ?? '').trim() as (typeof VALID_ROLES)[number]
  const team = String(body.team ?? '').trim() as (typeof VALID_TEAMS)[number]
  const language = String(body.language ?? '').trim() as (typeof VALID_LANGUAGES)[number]
  const password = String(body.password ?? '').trim()

  if (!full_name || !email || !role || !team || !language || !password) {
    return NextResponse.json({ error: 'All fields are required.' }, { status: 400 })
  }

  if (!VALID_ROLES.includes(role)) {
    return NextResponse.json({ error: 'Invalid role.' }, { status: 400 })
  }

  if (!VALID_TEAMS.includes(team)) {
    return NextResponse.json({ error: 'Invalid team.' }, { status: 400 })
  }

  if (!VALID_LANGUAGES.includes(language)) {
    return NextResponse.json({ error: 'Invalid language.' }, { status: 400 })
  }

  if (password.length < 6) {
    return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 })
  }

  const { data: createdUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name,
    },
  })

  if (createError || !createdUser.user) {
    return NextResponse.json(
      { error: createError?.message ?? 'Failed to create auth user.' },
      { status: 400 }
    )
  }

  const userId = createdUser.user.id

  const { error: profileError } = await supabaseAdmin.from('profiles').insert({
    id: userId,
    full_name,
    email,
    role,
    team,
    language,
  })

  if (profileError) {
    await supabaseAdmin.auth.admin.deleteUser(userId)

    return NextResponse.json(
      { error: profileError.message },
      { status: 400 }
    )
  }

  return NextResponse.json({ success: true })
}