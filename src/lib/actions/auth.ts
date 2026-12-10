"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { cookies, headers } from "next/headers"
import { createClient, createAdminClient } from "@/lib/supabase/server"
import { loginSchema, signupSchema, resetPasswordSchema, updatePasswordSchema } from "@/lib/validators/auth"
import { sanitizeRedirectPath } from "@/lib/security"

export type AuthActionResult = {
  success?: boolean
  error?: string
  message?: string
  email?: string
}

async function getRequestOrigin(): Promise<string> {
  try {
    const hdrs = await headers()
    const originHeader = hdrs.get("origin")
    if (originHeader) return originHeader.replace(/\/+$/, "")
    const forwardedHost = hdrs.get("x-forwarded-host") || hdrs.get("host")
    if (forwardedHost) {
      const proto = hdrs.get("x-forwarded-proto") || (forwardedHost.startsWith("localhost") ? "http" : "https")
      return `${proto}://${forwardedHost}`.replace(/\/+$/, "")
    }
  } catch {
    // fallback below
  }
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://study-plus-plus.vercel.app"
  return siteUrl.startsWith("http") ? siteUrl.replace(/\/+$/, "") : `https://${siteUrl.replace(/\/+$/, "")}`
}

export async function login(
  prevState: AuthActionResult | null,
  formData: FormData
): Promise<AuthActionResult> {
  const rawData = {
    email: formData.get("email"),
    password: formData.get("password"),
  }

  const parsed = loginSchema.safeParse(rawData)
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message }
  }

  const supabase = await createClient()
  const { data: authData, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  })

  if (error) {
    return { error: error.message === "Invalid login credentials" ? "البريد الإلكتروني أو كلمة المرور غير صحيحة" : error.message }
  }

  if (!authData.user) {
    return { error: "تعذر إنشاء جلسة الدخول. حاول مرة أخرى." }
  }

  const sessionToken = crypto.randomUUID()
  const client = createAdminClient() ?? supabase
  let sessionRegistrationFailed = false

  try {
    const { data, error: profileError } = await client
      .from("profiles")
      .update({
        email: authData.user.email,
        active_session_token: sessionToken,
        last_active_at: new Date().toISOString(),
      })
      .eq("id", authData.user.id)
      .select("id")
      .maybeSingle()

    if (profileError || !data) {
      console.error("[login] Failed to register active device session:", profileError)
      sessionRegistrationFailed = true
    }
  } catch (error) {
    console.error("[login] Failed to register active device session:", error)
    sessionRegistrationFailed = true
  }

  if (sessionRegistrationFailed) {
    const { error: signOutError } = await supabase.auth.signOut({ scope: "local" })
    if (signOutError) console.error("[login] Failed to clear auth session:", signOutError)
    const cookieStore = await cookies()
    cookieStore.delete("fci_device_session")
    return { error: "تعذر تأمين جلسة الدخول. حاول مرة أخرى بعد قليل." }
  }

  const cookieStore = await cookies()
  cookieStore.set("fci_device_session", sessionToken, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30,
  })

  const redirectTo = sanitizeRedirectPath(formData.get("redirectTo"))
  revalidatePath("/", "layout")
  redirect(redirectTo)
}

export async function signup(
  prevState: AuthActionResult | null,
  formData: FormData
): Promise<AuthActionResult> {
  const rawData = {
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    university: formData.get("university") || undefined,
    level: formData.get("level") || undefined,
  }

  const parsed = signupSchema.safeParse(rawData)
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message }
  }

  const origin = await getRequestOrigin()
  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${origin}/auth/callback`,
      data: {
        display_name: parsed.data.displayName,
        university: parsed.data.university,
        level: parsed.data.level,
      },
    },
  })

  if (error) {
    return { error: error.message }
  }

  // Ensure profile has email, name, university, and level populated immediately
  if (data.user) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = createAdminClient() || supabase
    try {
      await client
        .from("profiles")
        .upsert(
          {
            id: data.user.id,
            email: parsed.data.email,
            display_name: parsed.data.displayName,
            university: parsed.data.university || null,
            level: parsed.data.level ?? 1,
            role: "student",
          },
          { onConflict: "id" }
        )
    } catch (e) {
      console.warn("[signup] Error saving profile details:", e)
    }
  }

  // If user is immediately signed in (e.g. email confirmation off), or attempt auto-signin
  let activeUser = data.user
  let hasSession = !!data.session

  if (!hasSession && parsed.data.password) {
    // Attempt automatic signIn in case email confirmation is turned off in Supabase
    const { data: signInData } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    })
    if (signInData?.session && signInData?.user) {
      activeUser = signInData.user
      hasSession = true
    }
  }

  if (hasSession && activeUser) {
    const sessionToken = crypto.randomUUID()
    const client = createAdminClient() ?? supabase
    let sessionRegistrationFailed = false

    try {
      const { data: profile, error: profileError } = await client
        .from("profiles")
        .update({
          email: parsed.data.email,
          active_session_token: sessionToken,
          last_active_at: new Date().toISOString(),
        })
        .eq("id", activeUser.id)
        .select("id")
        .maybeSingle()

      if (profileError || !profile) {
        console.error("[signup] Failed to register active device session:", profileError)
        sessionRegistrationFailed = true
      }
    } catch (e) {
      console.error("[signup] Failed to register active device session:", e)
      sessionRegistrationFailed = true
    }

    if (sessionRegistrationFailed) {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" })
      if (signOutError) console.error("[signup] Failed to clear auth session:", signOutError)
      return { error: "تعذر تأمين جلسة الحساب. يمكنك تسجيل الدخول بعد قليل." }
    }

    const cookieStore = await cookies()
    cookieStore.set("fci_device_session", sessionToken, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30,
    })

    revalidatePath("/", "layout")
    redirect("/dashboard")
  }

  return {
    success: true,
    email: parsed.data.email,
    message: "تم إرسال رابط تأكيد الحساب إلى بريدك الإلكتروني بنجاح! يرجى مراجعة صندوق الوارد والضغط على الرابط لتفعيل حسابك والدخول للمنصة.",
  }
}

export async function requestPasswordReset(
  prevState: AuthActionResult | null,
  formData: FormData
): Promise<AuthActionResult> {
  const rawData = {
    email: formData.get("email"),
  }

  const parsed = resetPasswordSchema.safeParse(rawData)
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message }
  }

  const formattedOrigin = await getRequestOrigin()

  const supabase = await createClient()
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${formattedOrigin}/auth/callback?next=/reset-password`,
  })

  if (error) {
    return { error: error.message }
  }

  return {
    success: true,
    email: parsed.data.email,
    message: "تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني بنجاح! يرجى فحص صندوق الوارد والرسائل غير المرغوبة (Spam).",
  }
}

export async function updatePassword(
  prevState: AuthActionResult | null,
  formData: FormData
): Promise<AuthActionResult> {
  const rawData = {
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  }

  const parsed = updatePasswordSchema.safeParse(rawData)
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message }
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  })

  if (error) {
    return { error: error.message }
  }

  return {
    success: true,
    message: "تم تغيير كلمة المرور بنجاح! يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.",
  }
}

export async function logout() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const cookieStore = await cookies()
  const clientToken = cookieStore.get("fci_device_session")?.value

  if (user && clientToken) {
    const client = createAdminClient() ?? supabase
    const { error } = await client
      .from("profiles")
      .update({ active_session_token: null })
      .eq("id", user.id)
      .eq("active_session_token", clientToken)

    if (error) {
      console.error("[logout] Failed to clear active device session:", error)
    }
  }

  cookieStore.delete("fci_device_session")
  const { error: signOutError } = await supabase.auth.signOut({ scope: "local" })
  if (signOutError) console.error("[logout] Failed to clear auth session:", signOutError)

  revalidatePath("/", "layout")
}
