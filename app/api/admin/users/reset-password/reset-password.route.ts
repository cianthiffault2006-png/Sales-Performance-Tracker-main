import { NextRequest, NextResponse } from 'next/server'
import { requireAdminUser, supabaseAdmin } from '../../../../../lib/server-admin'

export async function POST(request: NextRequest) {
  const auth = await requireAdminUser(request)

  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const body = await request.json()

  const userId = String(body.userId ?? '').trim()
  const password = String(body.password ?? '').trim()

  if (!userId || !password) {
    return NextResponse.json({ error: 'User and password are required.' }, { status: 400 })
  }

  if (password.length < 6) {
    return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 })
  }

  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    password,
  })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  return NextResponse.json({ success: true })
}