"use server"

import { revalidatePath } from "next/cache"
import { createAdminClient } from "@/lib/supabase/server"
import { sanitizeInput } from "@/lib/security"
import { assertAdminCaller as baseAssertAdminCaller } from "@/lib/actions/adminUtils"
import type { UserRole } from "@/types/database"

const assertAdminCaller = () => baseAssertAdminCaller({ allowEditor: false })

export interface AdminMember {
  id: string
  display_name: string | null
  email?: string | null
  university: string | null
  level: number | null
  role: UserRole
  status?: string | null
  subscription_status?: string | null
  avatar_url?: string | null
  created_at: string
}

export interface AdminMembersResult {
  success: boolean
  members?: AdminMember[]
  error?: string
}

/**
 * Fetch platform members with deterministic ordering and pagination support.
 */
export async function getAdminMembers(page?: number, limit = 100): Promise<AdminMembersResult> {
  try {
    const { supabase } = await assertAdminCaller()

    let query = supabase
      .from("profiles")
      .select("id, display_name, email, university, level, role, status, subscription_status, avatar_url, created_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })

    if (page && page > 0) {
      const from = (page - 1) * limit
      const to = from + limit - 1
      query = query.range(from, to)
    }

    const { data, error } = await query

    if (error) {
      console.error("Failed to fetch admin members:", error.message)
      return { success: false, error: error.message }
    }

    return {
      success: true,
      members: (data as unknown as AdminMember[]) || [],
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطأ غير متوقع أثناء جلب الأعضاء"
    return { success: false, error: msg }
  }
}

/**
 * Update member details (display_name, role, level, university, status, subscription_status)
 */
export async function updateAdminMember(params: {
  id: string
  display_name: string
  role: UserRole
  level: number
  university?: string
  status?: string
  subscription_status?: string
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase } = await assertAdminCaller()

    const cleanName = sanitizeInput(params.display_name)
    const cleanUniversity = params.university ? sanitizeInput(params.university) : ""
    const cleanStatus = params.status ? sanitizeInput(params.status) : "active"

    // Use admin client if available to ensure permission, or standard client
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = createAdminClient() || supabase

    const updateData: Record<string, unknown> = {
      display_name: cleanName,
      role: params.role,
      level: params.level,
      university: cleanUniversity,
      status: cleanStatus,
    }

    if (params.subscription_status) {
      updateData.subscription_status = params.subscription_status
    }

    const { error } = await client
      .from("profiles")
      .update(updateData)
      .eq("id", params.id)

    if (error) {
      return { success: false, error: error.message }
    }

    if (params.subscription_status === "active") {
      // Auto-approve pending payment requests
      await client
        .from("payment_requests")
        .update({
          status: "approved",
          reviewed_at: new Date().toISOString(),
        })
        .eq("user_id", params.id)
        .eq("status", "pending")
    }

    revalidatePath("/admin")
    revalidatePath("/courses")
    revalidatePath("/dashboard")
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطأ أثناء تحديث بيانات العضو"
    return { success: false, error: msg }
  }
}

/**
 * Quick change of member role (e.g. promote to admin/editor or demote to student)
 */
export async function quickChangeMemberRole(
  memberId: string,
  newRole: UserRole
): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase } = await assertAdminCaller()

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = createAdminClient() || supabase

    const { error } = await client
      .from("profiles")
      .update({ role: newRole })
      .eq("id", memberId)

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath("/admin")
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطأ أثناء تغيير الرتبة"
    return { success: false, error: msg }
  }
}

/**
 * Delete or suspend a member profile
 */
export async function deleteAdminMember(
  memberId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase } = await assertAdminCaller()

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminClient: any = createAdminClient()

    if (adminClient?.auth?.admin) {
      // 1. Permanently delete from Supabase Auth (cascades to profile and kills active sessions)
      const { error: authErr } = await adminClient.auth.admin.deleteUser(memberId)
      if (authErr) {
        console.warn("[deleteAdminMember] Auth delete failed, falling back to profile delete:", authErr.message)
      }
    }

    // 2. Ensure profile row is removed
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = adminClient || supabase
    const { error } = await client
      .from("profiles")
      .delete()
      .eq("id", memberId)

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath("/admin")
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطأ أثناء حذف العضو"
    return { success: false, error: msg }
  }
}

