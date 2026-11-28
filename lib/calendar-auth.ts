import { createClient } from '@/lib/supabase/server'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import { refreshAccessToken } from '@/lib/google-calendar'
import { addSeconds, isPast, parseISO } from 'date-fns'

export async function getRequestClient(request: Request) {
  const bearerToken = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]

  if (bearerToken) {
    const supabase = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: { autoRefreshToken: false, persistSession: false },
        global: { headers: { Authorization: `Bearer ${bearerToken}` } },
      }
    )
    const { data: { user } } = await supabase.auth.getUser(bearerToken)
    return { supabase, user }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return { supabase, user }
}

export async function getValidAccessToken(supabase: SupabaseClient, userId: string) {
  const { data: profile } = await supabase
    .from('profiles')
    .select('google_access_token, google_refresh_token, google_token_expiry')
    .eq('id', userId)
    .single()

  if (!profile?.google_access_token) return null

  let accessToken = profile.google_access_token
  if (profile.google_token_expiry && isPast(parseISO(profile.google_token_expiry))) {
    if (!profile.google_refresh_token) return null
    const refreshed = await refreshAccessToken(profile.google_refresh_token)
    if (refreshed.error) return null
    accessToken = refreshed.access_token
    await supabase.from('profiles').update({
      google_access_token: accessToken,
      google_token_expiry: addSeconds(new Date(), refreshed.expires_in || 3600).toISOString(),
    }).eq('id', userId)
  }

  return accessToken
}
