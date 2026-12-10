"use server"

import { cookies } from "next/headers"
import { createClient, createAdminClient } from "@/lib/supabase/server"
import { isDeviceTokenValid } from "@/lib/auth/deviceSession"

export async function verifyDeviceSessionAction(): Promise<{
  valid: boolean
  isLoggedIn: boolean
  reason?: "other_device" | "verification_failed"
}> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { valid: true, isLoggedIn: false }
  }

  const cookieStore = await cookies()
  const clientToken = cookieStore.get("fci_device_session")?.value
  const client = createAdminClient() ?? supabase
  const { data: profile, error } = await client
    .from("profiles")
    .select("active_session_token")
    .eq("id", user.id)
    .maybeSingle()

  if (error) {
    console.error("[verifyDeviceSessionAction] Failed to verify device session:", error)
    return { valid: false, isLoggedIn: true, reason: "verification_failed" }
  }

  if (isDeviceTokenValid(profile?.active_session_token, clientToken)) {
    return { valid: true, isLoggedIn: true }
  }

  cookieStore.delete("fci_device_session")
  const { error: signOutError } = await supabase.auth.signOut({ scope: "local" })
  if (signOutError) {
    console.error("[verifyDeviceSessionAction] Failed to clear expired auth session:", signOutError)
  }

  return { valid: false, isLoggedIn: true, reason: "other_device" }
}
