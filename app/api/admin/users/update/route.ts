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

  const userId = String(body.userId ?? '').trim()
  const full_name = String(body.full_name ?? '').trim()
  const role = String(body.role ?? '').trim() as (typeof VALID_ROLES)[number]
  const team = String(body.team ?? '').trim() as (typeof VALID_TEAMS)[number]
  const language = String(body.language ?? '').trim() as (typeof VALID_LANGUAGES)[number]

  if (!userId || !full_name || !role || !team || !language) {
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

  const { error: profileError } = await supabaseAdmin
    .from('profiles')
    .update({
      full_name,
      role,
      team,
      language,
    })
    .eq('id', userId)

  if (profileError) {
    return NextResponse.json({ error: profileError.message }, { status: 400 })
  }

  const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    user_metadata: {
      full_name,
    },
  })

  if (authError) {
    return NextResponse.json({ error: authError.message }, { status: 400 })
  }

  return NextResponse.json({ success: true })
}