import { NextRequest, NextResponse } from 'next/server'
import { requireAdminUser, supabaseAdmin } from '../../../../../lib/server-admin'

export async function POST(request: NextRequest) {
  const auth = await requireAdminUser(request)

  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const body = await request.json()
  const userId = String(body.userId ?? '').trim()

  if (!userId) {
    return NextResponse.json({ error: 'User ID is required.' }, { status: 400 })
  }

  const { data: targetProfile } = await supabaseAdmin
    .from('profiles')
    .select('id, email')
    .eq('id', userId)
    .single()

  if (!targetProfile) {
    return NextResponse.json({ error: 'User not found.' }, { status: 404 })
  }

  // Delete auth user first — this is the operation most likely to fail.
  // If it succeeds, we know the user is gone from auth and we can safely
  // clean up their DB records. Reversing the order risked deleting the
  // profile and leaving an orphaned auth account if this call failed.
  const { error: deleteAuthError } = await supabaseAdmin.auth.admin.deleteUser(userId)

  if (deleteAuthError) {
    return NextResponse.json({ error: deleteAuthError.message }, { status: 400 })
  }

  // Clean up linked data after auth deletion succeeds.
  await supabaseAdmin.from('monthly_targets').delete().eq('rep_id', userId)
  await supabaseAdmin.from('sales_logs').delete().eq('rep_id', userId)
  await supabaseAdmin.from('profiles').delete().eq('id', userId)

  return NextResponse.json({ success: true })
}
