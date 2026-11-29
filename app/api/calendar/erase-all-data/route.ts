import { deleteCalendarEvent } from '@/lib/google-calendar'
import { getRequestClient, getValidAccessToken } from '@/lib/calendar-auth'
import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  const { supabase, user } = await getRequestClient(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const accessToken = await getValidAccessToken(supabase, user.id)

  let googleDeleted = 0
  let googleFailed = 0

  if (accessToken) {
    const [{ data: syncedRevisions }, { data: syncedEvents }] = await Promise.all([
      supabase.from('revisions').select('id, google_event_id').eq('user_id', user.id).not('google_event_id', 'is', null),
      supabase.from('events').select('id, google_event_id').eq('user_id', user.id).not('google_event_id', 'is', null),
    ])

    const googleEventIds = [
      ...(syncedRevisions ?? []).map((row) => row.google_event_id as string),
      ...(syncedEvents ?? []).map((row) => row.google_event_id as string),
    ]

    for (const googleEventId of googleEventIds) {
      try {
        await deleteCalendarEvent(accessToken, googleEventId)
        googleDeleted++
      } catch {
        googleFailed++
      }
    }
  }

  await Promise.all([
    supabase.from('revisions').delete().eq('user_id', user.id),
    supabase.from('topics').delete().eq('user_id', user.id),
    supabase.from('subjects').delete().eq('user_id', user.id),
    supabase.from('events').delete().eq('user_id', user.id),
  ])

  return NextResponse.json({ deleted: true, googleDeleted, googleFailed })
}
