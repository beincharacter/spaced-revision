import { createCalendarEvent } from '@/lib/google-calendar'
import { getRequestClient, getValidAccessToken } from '@/lib/calendar-auth'
import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  const { supabase, user } = await getRequestClient(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  // reminderMinutes: -1 = no reminder; otherwise minutes from midnight (e.g. 9*60 = 9:00 AM)
  const reminderMinutes: number = body.reminderMinutes ?? 9 * 60
  // IANA timezone sent by the browser so events fire at the right local time
  const timeZone: string | undefined = body.timeZone || undefined

  const accessToken = await getValidAccessToken(supabase, user.id)
  if (!accessToken) {
    return NextResponse.json({ error: 'Google Calendar not connected or token expired — please reconnect' }, { status: 400 })
  }

  const { data: revisions } = await supabase
    .from('revisions')
    .select('*, topic:topics(name, subject:subjects(name))')
    .eq('user_id', user.id)
    .eq('status', 'pending')
    .is('google_event_id', null)
    .order('scheduled_date')
    .limit(250)

  let synced = 0
  let failed = 0

  for (const rev of revisions || []) {
    const topicName = (rev.topic as { name: string })?.name || 'Unknown Topic'
    const subjectName = (rev.topic as { subject?: { name: string } })?.subject?.name

    const event = await createCalendarEvent(accessToken, {
      title: `Revise — ${topicName}`,
      date: rev.scheduled_date,
      description: [
        subjectName ? `Subject: ${subjectName}` : '',
        `Revision #${rev.revision_number}`,
        '',
        'ofcourse ILOVEYOU <3',
      ].filter(Boolean).join('\n'),
      reminderMinutes,
      timeZone,
    })

    if (event.id) {
      await supabase.from('revisions').update({ google_event_id: event.id }).eq('id', rev.id)
      synced++
    } else {
      failed++
    }
  }

  const { data: events } = await supabase
    .from('events')
    .select('*')
    .eq('user_id', user.id)
    .is('google_event_id', null)
    .order('event_date')
    .limit(250)

  let eventsSynced = 0
  let eventsFailed = 0

  for (const evt of events || []) {
    const created = await createCalendarEvent(accessToken, {
      title: evt.title,
      date: evt.event_date,
      description: evt.notes || '',
      reminderMinutes,
      timeZone,
    })

    if (created.id) {
      await supabase.from('events').update({ google_event_id: created.id }).eq('id', evt.id)
      eventsSynced++
    } else {
      eventsFailed++
    }
  }

  const totalSynced = synced + eventsSynced
  const totalFailed = failed + eventsFailed

  return NextResponse.json({
    synced: totalSynced,
    failed: totalFailed,
    message: `${totalSynced} item${totalSynced !== 1 ? 's' : ''} synced to Google Calendar`,
  })
}
