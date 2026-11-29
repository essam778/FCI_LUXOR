"use server"

import { revalidatePath } from "next/cache"
import { createClient, createAdminClient } from "@/lib/supabase/server"
import { sanitizeInput } from "@/lib/security"
import { dispatchRealNotification } from "@/lib/notifications"
import { assertAdminCaller } from "@/lib/actions/adminUtils"

export interface PaymentRequestItem {
  id: string
  user_id: string
  payment_method: "vodafone_cash" | "instapay"
  sender_phone: string
  reference_number: string
  amount: number
  screenshot_url?: string | null
  status: "pending" | "approved" | "rejected"
  admin_notes?: string | null
  created_at: string
  reviewed_at?: string | null
  user?: {
    display_name: string | null
    email: string | null
    level: number | null
    university: string | null
  }
}

/**
 * Get current user's subscription status and latest payment request
 */
export async function getCurrentUserSubscription() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return {
        isAuthenticated: false,
        subscriptionStatus: "unpaid" as const,
        role: "guest" as const,
        activeRequest: null,
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = createAdminClient() || supabase

    const { data: profile } = await client
      .from("profiles")
      .select("role, subscription_status")
      .eq("id", user.id)
      .single()

    const role = profile?.role || "student"
    const subStatus = profile?.subscription_status || "unpaid"

    // If admin or editor, they always have active access
    if (role === "admin" || role === "editor") {
      return {
        isAuthenticated: true,
        subscriptionStatus: "active" as const,
        role,
        activeRequest: null,
      }
    }

    // Fetch latest payment request if any
    const { data: latestReq } = await client
      .from("payment_requests")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()

    return {
      isAuthenticated: true,
      subscriptionStatus: (subStatus as "unpaid" | "pending" | "active" | "lifetime"),
      role,
      activeRequest: latestReq as PaymentRequestItem | null,
    }
  } catch (err) {
    console.error("[getCurrentUserSubscription] error:", err)
    return {
      isAuthenticated: false,
      subscriptionStatus: "unpaid" as const,
      role: "guest" as const,
      activeRequest: null,
    }
  }
}

/**
 * Submit payment confirmation with receipt screenshot
 */
export async function submitPaymentRequestAction(
  formData: FormData
): Promise<{ success: boolean; error?: string; message?: string }> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return { success: false, error: "يجب تسجيل الدخول أولاً لإرسال طلب التفعيل." }
    }

    const paymentMethod = formData.get("paymentMethod")
    const senderPhone = formData.get("senderPhone")
    const referenceNumber = formData.get("referenceNumber")
    const receiptFile = formData.get("receiptFile") as File | null

    if (
      (paymentMethod !== "instapay" && paymentMethod !== "vodafone_cash") ||
      typeof senderPhone !== "string" ||
      typeof referenceNumber !== "string"
    ) {
      return { success: false, error: "يرجى تعبئة جميع بيانات التحويل المطلوبة." }
    }

    const cleanMethod = paymentMethod
    const cleanPhone = sanitizeInput(senderPhone)
    const cleanRef = sanitizeInput(referenceNumber)

    if (!cleanPhone || !cleanRef || cleanPhone.length > 64 || cleanRef.length > 128) {
      return { success: false, error: "يرجى إدخال رقم هاتف ورقم مرجعي صالحين." }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = createAdminClient() || supabase

    // Upload receipt file if provided
    let screenshotUrl = ""
    if (receiptFile && receiptFile instanceof File && receiptFile.size > 0) {
      // Validate file size: Max 5MB
      const MAX_RECEIPT_SIZE = 5 * 1024 * 1024
      if (receiptFile.size > MAX_RECEIPT_SIZE) {
        return { success: false, error: "حجم صورة الإيصال كبير جداً. الحد الأقصى 5 ميجابايت." }
      }

      // Validate allowed mime types
      const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]
      if (receiptFile.type && !allowedTypes.includes(receiptFile.type.toLowerCase())) {
        return { success: false, error: "نوع الملف غير مدعوم. يرجى إرفاق صورة (JPEG, PNG, WEBP)." }
      }

      const rawExt = receiptFile.name.split(".").pop()?.toLowerCase() || "jpg"
      const safeExt = ["jpg", "jpeg", "png", "webp"].includes(rawExt) ? rawExt : "jpg"
      const fileName = `receipt-${user.id}-${Date.now()}.${safeExt}`

      try {
        const uploadPromise = client.storage
          .from("payment-receipts")
          .upload(fileName, receiptFile, {
            upsert: true,
            contentType: receiptFile.type || "image/jpeg",
          })

        const timeoutPromise = new Promise<{ data: null; error: { message: string } }>((resolve) =>
          setTimeout(() => resolve({ data: null, error: { message: "Upload timed out after 4s" } }), 4000)
        )

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const raceResult: any = await Promise.race([uploadPromise, timeoutPromise])

        if (!raceResult?.error && raceResult?.data?.path) {
          // Store relative path for private signed URL generation
          screenshotUrl = raceResult.data.path
        } else {
          console.warn("[submitPaymentRequest] Storage upload warning:", raceResult?.error?.message)
        }
      } catch (uploadEx) {
        console.warn("[submitPaymentRequest] Storage exception handled:", uploadEx)
      }
    }

    // Insert payment request
    const { data: request, error: insertErr } = await client
      .from("payment_requests")
      .insert({
        user_id: user.id,
        payment_method: cleanMethod,
        sender_phone: cleanPhone,
        reference_number: cleanRef,
        amount: 30,
        screenshot_url: screenshotUrl || null,
        status: "pending",
      })
      .select("id")
      .single()

    if (insertErr || !request) {
      if (insertErr) {
        return { success: false, error: `فشل تسجيل الطلب: ${insertErr.message}` }
      }
      return { success: false, error: "فشل تسجيل الطلب: لم يتم إرجاع معرّف الطلب." }
    }

    // Update profile subscription_status to pending
    const { data: pendingProfile, error: profileError } = await client
      .from("profiles")
      .update({ subscription_status: "pending" })
      .eq("id", user.id)
      .select("id")
      .maybeSingle()

    if (profileError || !pendingProfile) {
      const { error: cleanupError } = await client
        .from("payment_requests")
        .delete()
        .eq("id", request.id)
        .eq("user_id", user.id)

      const profileFailure = profileError?.message || "لم يتم العثور على ملف المستخدم"
      const cleanupFailure = cleanupError ? ` تعذر التراجع عن تسجيل الطلب: ${cleanupError.message}` : ""
      return {
        success: false,
        error: `تم رفض تحديث حالة الاشتراك: ${profileFailure}.${cleanupFailure}`,
      }
    }

    // Dispatch real in-app notification to the student
    await dispatchRealNotification({
      target_type: "user",
      target_user_id: user.id,
      title: "تم استلام طلب تفعيل اشتراكك ⏳",
      message: `تم تسجيل طلب التفعيل برقم مرجعي (${cleanRef}). جاري المراجعة وسنقوم بفتح المقررات لك في أقرب وقت.`,
      link: "/dashboard",
      notification_type: "info",
    })

    revalidatePath("/courses")
    revalidatePath("/dashboard")
    revalidatePath("/admin")

    return {
      success: true,
      message: "تم إرسال طلب التفعيل بنجاح! جاري مراجعة التحويل وتفعيل الحساب فوراً.",
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "حدث خطأ غير متوقع أثناء إرسال الطلب"
    return { success: false, error: msg }
  }
}

interface RawPaymentRequest {
  id: string
  user_id: string
  payment_method: "vodafone_cash" | "instapay"
  sender_phone: string
  reference_number: string
  amount: number
  screenshot_url?: string | null
  status: "pending" | "approved" | "rejected"
  admin_notes?: string | null
  created_at: string
  reviewed_at?: string | null
}

interface RawProfile {
  id: string
  display_name: string | null
  email: string | null
  level: number | null
  university: string | null
}

/**
 * Fetch all payment requests for Admin review
 */
export async function getAdminPaymentRequestsAction(): Promise<{
  success: boolean
  requests?: PaymentRequestItem[]
  error?: string
}> {
  try {
    const { client } = await assertAdminCaller()

    const { data: requests, error } = await client
      .from("payment_requests")
      .select(`
        id,
        user_id,
        payment_method,
        sender_phone,
        reference_number,
        amount,
        screenshot_url,
        status,
        admin_notes,
        created_at,
        reviewed_at
      `)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })

    if (error) {
      return { success: false, error: error.message }
    }

    const rawRequests = (requests || []) as RawPaymentRequest[]

    // Fetch user profiles for these requests
    const userIds = Array.from(new Set(rawRequests.map((r) => r.user_id)))
    const usersMap: Record<string, { display_name: string | null; email: string | null; level: number | null; university: string | null }> = {}

    if (userIds.length > 0) {
      const { data: profiles } = await client
        .from("profiles")
        .select("id, display_name, email, level, university")
        .in("id", userIds)

      if (profiles) {
        const rawProfiles = profiles as RawProfile[]
        rawProfiles.forEach((p) => {
          usersMap[p.id] = {
            display_name: p.display_name,
            email: p.email,
            level: p.level,
            university: p.university,
          }
        })
      }
    }

    const mapped: PaymentRequestItem[] = await Promise.all(
      rawRequests.map(async (r) => {
        let displayScreenshot = r.screenshot_url
        if (displayScreenshot) {
          // If stored as path, or from payment-receipts bucket, generate private signed URL
          const isFullUrl = displayScreenshot.startsWith("http://") || displayScreenshot.startsWith("https://")
          const filePath = isFullUrl
            ? displayScreenshot.split("/payment-receipts/").pop()
            : displayScreenshot

          if (filePath && !filePath.startsWith("http")) {
            try {
              const { data: signedData } = await client.storage
                .from("payment-receipts")
                .createSignedUrl(decodeURIComponent(filePath), 3600)
              if (signedData?.signedUrl) {
                displayScreenshot = signedData.signedUrl
              }
            } catch {
              // fallback to original
            }
          }
        }

        return {
          ...r,
          screenshot_url: displayScreenshot,
          user: usersMap[r.user_id] || {
            display_name: "مستخدم",
            email: null,
            level: null,
            university: null,
          },
        }
      })
    )

    return { success: true, requests: mapped }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "تعذر جلب طلبات الدفع"
    return { success: false, error: msg }
  }
}

/**
 * Admin action: Approve payment request and activate student account
 */
export async function approvePaymentRequestAction(
  requestId: string,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { client, user: adminUser } = await assertAdminCaller()

    // 1. Update payment request status
    const { data: updatedRequest, error: reqErr } = await client
      .from("payment_requests")
      .update({
        status: "approved",
        reviewed_at: new Date().toISOString(),
        reviewed_by: adminUser.id,
      })
      .eq("id", requestId)
      .eq("user_id", userId)
      .eq("status", "pending")
      .select("id, user_id")
      .maybeSingle()

    if (reqErr) {
      return { success: false, error: reqErr.message }
    }
    if (!updatedRequest) {
      return { success: false, error: "الطلب غير موجود أو تمت مراجعته مسبقاً." }
    }

    // 2. Activate user subscription in profiles
    const { data: updatedProfile, error: profErr } = await client
      .from("profiles")
      .update({
        subscription_status: "active",
      })
      .eq("id", updatedRequest.user_id)
      .select("id")
      .maybeSingle()

    if (profErr || !updatedProfile) {
      const { error: rollbackError } = await client
        .from("payment_requests")
        .update({ status: "pending", reviewed_at: null, reviewed_by: null })
        .eq("id", updatedRequest.id)
        .eq("status", "approved")

      const reason = profErr?.message || "لم يتم العثور على ملف الطالب"
      const rollbackMessage = rollbackError ? ` تعذر إعادة الطلب إلى الانتظار: ${rollbackError.message}` : ""
      return { success: false, error: `تعذر تفعيل اشتراك الطالب: ${reason}.${rollbackMessage}` }
    }

    // 3. Send celebratory in-app notification to the student
    await dispatchRealNotification({
      target_type: "user",
      target_user_id: userId,
      title: "تم تفعيل اشتراكك بنجاح! 🚀🎉",
      message: "مرحباً بك! تم تأكيد تحويلك بنجاح وفتح جميع المقررات والمحاضرات والخرائط بالكامل.",
      link: "/courses",
      notification_type: "success",
    })

    revalidatePath("/courses")
    revalidatePath("/dashboard")
    revalidatePath("/admin")

    return { success: true }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "فشل تفعيل الطلب"
    return { success: false, error: msg }
  }
}

/**
 * Admin action: Reject payment request with reason
 */
export async function rejectPaymentRequestAction(
  requestId: string,
  userId: string,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { client, user: adminUser } = await assertAdminCaller()

    const cleanReason = reason ? sanitizeInput(reason) : "لم يتم التأكد من صحة التحويل"

    // 1. Update payment request
    const { data: updatedRequest, error: reqErr } = await client
      .from("payment_requests")
      .update({
        status: "rejected",
        admin_notes: cleanReason,
        reviewed_at: new Date().toISOString(),
        reviewed_by: adminUser.id,
      })
      .eq("id", requestId)
      .eq("user_id", userId)
      .eq("status", "pending")
      .select("id, user_id")
      .maybeSingle()

    if (reqErr) {
      return { success: false, error: reqErr.message }
    }
    if (!updatedRequest) {
      return { success: false, error: "الطلب غير موجود أو تمت مراجعته مسبقاً." }
    }

    // 2. Set profile back to unpaid
    const { data: updatedProfile, error: profileError } = await client
      .from("profiles")
      .update({
        subscription_status: "unpaid",
      })
      .eq("id", updatedRequest.user_id)
      .select("id")
      .maybeSingle()

    if (profileError || !updatedProfile) {
      const { error: rollbackError } = await client
        .from("payment_requests")
        .update({ status: "pending", admin_notes: null, reviewed_at: null, reviewed_by: null })
        .eq("id", updatedRequest.id)
        .eq("status", "rejected")

      const reasonMessage = profileError?.message || "لم يتم العثور على ملف الطالب"
      const rollbackMessage = rollbackError ? ` تعذر إعادة الطلب إلى الانتظار: ${rollbackError.message}` : ""
      return { success: false, error: `تعذر تحديث حالة اشتراك الطالب: ${reasonMessage}.${rollbackMessage}` }
    }

    // 3. Notify student
    await dispatchRealNotification({
      target_type: "user",
      target_user_id: userId,
      title: "تنبيه بخصوص طلب التفعيل ⚠️",
      message: `تعذر تأكيد تحويلك: ${cleanReason}. يرجى مراجعة الرقم المرجعي أو إعادة المحاولة.`,
      link: "/courses",
      notification_type: "warning",
    })

    revalidatePath("/courses")
    revalidatePath("/dashboard")
    revalidatePath("/admin")

    return { success: true }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "فشل رفض الطلب"
    return { success: false, error: msg }
  }
}

/**
 * Admin direct action: Toggle user subscription status directly from members list
 */
export async function toggleUserSubscriptionAction(
  userId: string,
  newStatus: "active" | "unpaid"
): Promise<{ success: boolean; error?: string }> {
  try {
    const { client } = await assertAdminCaller()

    const { error } = await client
      .from("profiles")
      .update({
        subscription_status: newStatus,
      })
      .eq("id", userId)

    if (error) {
      return { success: false, error: error.message }
    }

    if (newStatus === "active") {
      // Also approve any pending payment requests for this user
      const { error: requestError } = await client
        .from("payment_requests")
        .update({
          status: "approved",
          reviewed_at: new Date().toISOString(),
        })
        .eq("user_id", userId)
        .eq("status", "pending")

      if (requestError) {
        return {
          success: false,
          error: `تم تفعيل الاشتراك، لكن تعذر اعتماد طلبات الدفع المعلقة: ${requestError.message}`,
        }
      }

      await dispatchRealNotification({
        target_type: "user",
        target_user_id: userId,
        title: "تم تفعيل اشتراكك يدوياً من الإدارة ⚡",
        message: "أصبح بإمكانك الآن تصفح كافة المواد والمحاضرات في المنصة.",
        link: "/courses",
        notification_type: "success",
      })
    }

    revalidatePath("/courses")
    revalidatePath("/admin")
    revalidatePath("/dashboard")
    return { success: true }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "فشل تعديل حالة الاشتراك"
    return { success: false, error: msg }
  }
}

/**
 * Admin action: Manually activate any student by email or User UUID
 */
export async function manuallyActivateUserByEmailOrIdAction(
  identifier: string
): Promise<{
  success: boolean
  error?: string
  user?: { id: string; display_name: string | null; email: string | null }
}> {
  try {
    const { client } = await assertAdminCaller()
    const cleanQuery = sanitizeInput(identifier.trim())

    if (!cleanQuery) {
      return { success: false, error: "Please enter a valid student email or User ID" }
    }

    // Try finding profile by exact ID if UUID format, or case-insensitive email
    let targetProfile = null

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanQuery)

    if (isUuid) {
      const { data } = await client
        .from("profiles")
        .select("id, display_name, email")
        .eq("id", cleanQuery)
        .maybeSingle()
      targetProfile = data
    }

    if (!targetProfile) {
      const { data } = await client
        .from("profiles")
        .select("id, display_name, email")
        .ilike("email", cleanQuery)
        .maybeSingle()
      targetProfile = data
    }

    // If still not found, try display_name partial search
    if (!targetProfile) {
      const { data } = await client
        .from("profiles")
        .select("id, display_name, email")
        .ilike("display_name", cleanQuery)
        .limit(1)
      if (data && data.length > 0) {
        targetProfile = data[0]
      }
    }

    // If still not found, search directly in Supabase auth.users to ensure zero-failure fallback
    if (!targetProfile) {
      try {
        const adminClient = createAdminClient()
        if (adminClient?.auth?.admin) {
          const { data: authData } = await adminClient.auth.admin.listUsers({ perPage: 1000 })
          const matchedUser = authData?.users?.find(
            (u) =>
              (u.email && u.email.toLowerCase() === cleanQuery.toLowerCase()) ||
              u.id.toLowerCase() === cleanQuery.toLowerCase()
          )

          if (matchedUser) {
            // Check if profile exists for this user
            const { data: existingProf } = await client
              .from("profiles")
              .select("id, display_name, email")
              .eq("id", matchedUser.id)
              .maybeSingle()

            const userEmail = matchedUser.email || cleanQuery
            const userName =
              existingProf?.display_name ||
              matchedUser.user_metadata?.display_name ||
              matchedUser.user_metadata?.full_name ||
              matchedUser.email?.split("@")[0] ||
              "طالب"

            if (existingProf) {
              targetProfile = {
                ...existingProf,
                email: existingProf.email || userEmail,
                display_name: userName,
              }
              // Backfill email in profiles
              await client
                .from("profiles")
                .update({ email: userEmail, display_name: userName })
                .eq("id", matchedUser.id)
            } else {
              // Profile didn't exist at all, create it fresh
              await client.from("profiles").insert({
                id: matchedUser.id,
                email: userEmail,
                display_name: userName,
                role: "student",
                subscription_status: "active",
                status: "active",
              })
              targetProfile = { id: matchedUser.id, display_name: userName, email: userEmail }
            }
          }
        }
      } catch (authSearchErr) {
        console.warn("[manuallyActivateUserByEmailOrIdAction] Auth list search warning:", authSearchErr)
      }
    }

    if (!targetProfile) {
      return {
        success: false,
        error: `لم يتم العثور على أي مستخدم مسجل بالبريد أو المعرف: "${cleanQuery}". تأكد من صحة البريد.`,
      }
    }

    // Activate subscription & ensure email is populated
    const updatePayload: Record<string, string> = {
      subscription_status: "active",
    }
    if (targetProfile.email) {
      updatePayload.email = targetProfile.email
    }

    const { error: updateErr } = await client
      .from("profiles")
      .update(updatePayload)
      .eq("id", targetProfile.id)

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    // Also auto-approve any pending payment requests for this user
    const { error: requestError } = await client
      .from("payment_requests")
      .update({
        status: "approved",
        reviewed_at: new Date().toISOString(),
      })
      .eq("user_id", targetProfile.id)
      .eq("status", "pending")

    if (requestError) {
      return {
        success: false,
        error: `تم تفعيل الاشتراك، لكن تعذر اعتماد طلبات الدفع المعلقة: ${requestError.message}`,
      }
    }

    // Send notification
    await dispatchRealNotification({
      target_type: "user",
      target_user_id: targetProfile.id,
      title: "تم تفعيل اشتراكك يدوياً من الإدارة ⚡",
      message: "أصبح بإمكانك الآن تصفح كافة المواد والمحاضرات في المنصة بالكامل.",
      link: "/courses",
      notification_type: "success",
    })

    revalidatePath("/courses")
    revalidatePath("/admin")
    revalidatePath("/dashboard")

    return {
      success: true,
      user: {
        id: targetProfile.id,
        display_name: targetProfile.display_name,
        email: targetProfile.email,
      },
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to activate user"
    return { success: false, error: msg }
  }
}

/**
 * Admin action: Clear / purge all payment requests (e.g. For resetting testing data)
 */
export async function clearAllPaymentRequestsAction(): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const { client } = await assertAdminCaller()

    // Delete all records in payment_requests
    const { error } = await client
      .from("payment_requests")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000")

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath("/admin")
    return { success: true }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to clear payment requests"
    return { success: false, error: msg }
  }
}
