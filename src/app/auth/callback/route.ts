import { NextResponse, type NextRequest } from "next/server"
import { createServerClient, type CookieOptions } from "@supabase/ssr"
import type { SupabaseClient } from "@supabase/supabase-js"
import { createAdminClient } from "@/lib/supabase/server"
import type { Database } from "@/types/database"
import type { EmailOtpType } from "@supabase/supabase-js"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get("code")
  const tokenHash = searchParams.get("token_hash")
  const otpType = searchParams.get("type") as EmailOtpType | null
  const rawNext = searchParams.get("next") ?? "/dashboard"

  // Prevent Open Redirect: ensure next is a relative path starting with a single '/'
  const next =
    rawNext.startsWith("/") && !rawNext.startsWith("//") && !rawNext.startsWith("/\\")
      ? rawNext
      : "/dashboard"

  // Determine correct host for reverse proxies / Vercel
  const forwardedHost = request.headers.get("x-forwarded-host")
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https"
  const isLocalEnv = process.env.NODE_ENV === "development"
  const baseUrl = isLocalEnv
    ? origin
    : forwardedHost
    ? `${forwardedProto}://${forwardedHost}`
    : origin

  // Check if provider returned an error
  const oauthError = searchParams.get("error")
  const oauthErrorDescription = searchParams.get("error_description")
  if (oauthError || oauthErrorDescription) {
    console.error("[AuthCallback] OAuth provider returned error:", {
      error: oauthError,
      description: oauthErrorDescription,
    })
    const msg = oauthErrorDescription || "فشل تسجيل الدخول بواسطة Google أو تم إلغاؤه"
    return NextResponse.redirect(
      `${baseUrl}/login?error=auth_callback_failed&message=${encodeURIComponent(msg)}`
    )
  }

  if (!code && !(tokenHash && otpType)) {
    console.warn("[AuthCallback] Missing authorization code in request")
    return NextResponse.redirect(
      `${baseUrl}/login?error=auth_callback_failed&message=${encodeURIComponent("رمز التفويض مفقود أو غير صالح")}`
    )
  }

  // Collect cookies set by Supabase SSR so they are attached directly to the redirect response
  const cookiesToApply: { name: string; value: string; options: CookieOptions }[] = []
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
        cookiesToSet.forEach((c) => cookiesToApply.push(c))
      },
    },
  }) as unknown as SupabaseClient<Database>

  let authUser = null
  let authError = null

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    authUser = data?.user ?? null
    authError = error
  } else if (tokenHash && otpType) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    })
    authUser = data?.user ?? null
    authError = error
  }

  if (authError || !authUser) {
    console.error("[AuthCallback] Failed exchanging code/token for session:", authError)
    const errorMsg = authError?.message?.includes("code verifier")
      ? "انتهت صلاحية جلسة تسجيل الدخول أو تغيّر نطاق المتصفح، يُرجى إعادة المحاولة من نفس الصفحة."
      : authError?.message || "فشل التحقق من جلسة الدخول"
    return NextResponse.redirect(
      `${baseUrl}/login?error=auth_callback_failed&message=${encodeURIComponent(errorMsg)}`
    )
  }

  const user = authUser

  // Each successful authentication replaces the account's previous device session.
  const deviceToken = crypto.randomUUID()

  const displayName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.user_metadata?.display_name ||
    user.email?.split("@")[0] ||
    "طالب"

  const client = createAdminClient() ?? supabase

  // Check if existing profile
  const { data: existingProfile, error: profileLookupError } = await client
    .from("profiles")
    .select("id, role, subscription_status, active_session_token, display_name")
    .eq("id", user.id)
    .maybeSingle()

  if (profileLookupError) {
    console.error("[AuthCallback] Failed to load user profile:", profileLookupError)
    return NextResponse.redirect(
      `${baseUrl}/login?error=auth_callback_failed&message=${encodeURIComponent("تعذر تفعيل جلسة آمنة. حاول تسجيل الدخول مرة أخرى.")}`
    )
  }

  let profileWriteError: { message: string } | null = null
  if (existingProfile) {
    const { data: updatedProfile, error } = await client
      .from("profiles")
      .update({
        active_session_token: deviceToken,
        email: user.email,
        display_name: existingProfile.display_name || displayName,
        last_active_at: new Date().toISOString(),
      })
      .eq("id", user.id)
      .select("id")
      .maybeSingle()
    if (error || !updatedProfile) {
      profileWriteError = error ?? new Error("Profile disappeared while registering the session")
    }
  } else {
    // Insert fresh profile for new OAuth user
    const { data: insertedProfile, error } = await client
      .from("profiles")
      .insert({
        id: user.id,
        email: user.email,
        display_name: displayName,
        role: "student",
        subscription_status: "unpaid",
        active_session_token: deviceToken,
        last_active_at: new Date().toISOString(),
      })
      .select("id")
      .maybeSingle()
    if (error || !insertedProfile) {
      profileWriteError = error ?? new Error("Profile was not created while registering the session")
    }
  }

  if (profileWriteError) {
    console.error("[AuthCallback] Failed to register active device session:", profileWriteError)
    return NextResponse.redirect(
      `${baseUrl}/login?error=auth_callback_failed&message=${encodeURIComponent("تعذر تفعيل جلسة آمنة. حاول تسجيل الدخول مرة أخرى.")}`
    )
  }

  const response = NextResponse.redirect(`${baseUrl}${next}`)
  cookiesToApply.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, options)
  })
  response.cookies.set("fci_device_session", deviceToken, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30, // 30 days
  })

  return response
}
