import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import type { Database } from '@/types/database'
import { isDeviceTokenValid } from '@/lib/auth/deviceSession'

export async function updateSession(request: NextRequest) {
  // If request contains an OAuth code or recovery code but arrived at a page other than /auth/callback
  // (e.g. Supabase default Site URL fallback to '/'), forward it to /auth/callback immediately:
  if (
    request.nextUrl.searchParams.has('code') &&
    !request.nextUrl.pathname.startsWith('/auth/callback')
  ) {
    const callbackUrl = request.nextUrl.clone()
    // Preserve the original destination as `next` if not already set
    if (!callbackUrl.searchParams.has('next') && request.nextUrl.pathname !== '/') {
      callbackUrl.searchParams.set('next', request.nextUrl.pathname)
    }
    callbackUrl.pathname = '/auth/callback'
    return NextResponse.redirect(callbackUrl)
  }

  // Let /auth/callback handle PKCE code exchange and cookies without middleware interference
  if (request.nextUrl.pathname.startsWith('/auth/callback')) {
    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_SUPABASE_ANON!

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        supabaseResponse = NextResponse.next({
          request,
        })
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        )
      },
    },
  })

  // IMPORTANT: avoid writing logic between createServerClient and getUser
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname

  if (user) {
    const { data: profileData, error } = await supabase
      .from("profiles")
      .select("active_session_token")
      .eq("id", user.id)
      .maybeSingle()

    if (error) {
      console.error("[middleware] Failed to verify device session:", error)
      return new NextResponse("Unable to verify your session. Please try again.", {
        status: 503,
      })
    }

    const profile = profileData as { active_session_token: string | null } | null
    const deviceToken = request.cookies.get("fci_device_session")?.value
    if (!isDeviceTokenValid(profile?.active_session_token, deviceToken)) {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" })
      if (signOutError) {
        console.error("[middleware] Failed to clear an expired auth session:", signOutError)
      }

      const loginUrl = request.nextUrl.clone()
      loginUrl.pathname = "/login"
      loginUrl.search = ""
      loginUrl.searchParams.set("error", "session_expired_other_device")

      const response = NextResponse.redirect(loginUrl)
      supabaseResponse.cookies.getAll().forEach((cookie) => {
        response.cookies.set(cookie)
      })
      response.cookies.set("fci_device_session", "", {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 0,
      })
      return response
    }
  }

  // Protected routes check: /dashboard, /review, /quiz/*, /admin/*
  const isProtected =
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/review') ||
    pathname.startsWith('/quiz') ||
    pathname.startsWith('/admin')

  if (!user && isProtected) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.searchParams.set('redirectTo', pathname)
    return NextResponse.redirect(url)
  }

  // Keep the login page available so an authenticated user can switch accounts.
  if (user && pathname === '/signup') {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}
