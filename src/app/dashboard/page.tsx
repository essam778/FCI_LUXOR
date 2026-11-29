import { redirect } from "next/navigation"
import Link from "next/link"
import { createClient, createAdminClient } from "@/lib/supabase/server"
import { LayoutDashboard, BookOpen, GraduationCap, ShieldCheck, ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EditProfileModal } from "@/components/dashboard/EditProfileModal"
import { StudentAvatar } from "@/components/dashboard/StudentAvatar"
import { StudentSubscriptionWidget } from "@/components/dashboard/StudentSubscriptionWidget"

import type { Database } from "@/types/database"

type Profile = Database["public"]["Tables"]["profiles"]["Row"]

export default async function DashboardPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/login?redirectTo=/dashboard")
  }

  // Asynchronous Parallel Execution: Fetch profile and latest payment request concurrently
  // Selective Data Fetching: Retrieve all columns required by the dashboard including subscription_status
  const [profileRes, paymentReqRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, level, display_name, university, role, avatar_url, subscription_status, status")
      .eq("id", user.id)
      .single(),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from("payment_requests")
      .select("id, user_id, payment_method, sender_phone, reference_number, amount, status, admin_notes, created_at, reviewed_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  let profile = profileRes.data as Profile | null

  // Self-healing: if auth user has no profile row yet, auto-generate one immediately
  if (!profile && user) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin: any = createAdminClient() || supabase
    const { data: newProf } = await admin
      .from("profiles")
      .upsert(
        {
          id: user.id,
          email: user.email,
          display_name: user.user_metadata?.display_name || user.email?.split("@")[0] || "طالب",
          role: "student",
          subscription_status: "unpaid",
          status: "active",
          level: 1,
        },
        { onConflict: "id" }
      )
      .select("id, level, display_name, university, role, avatar_url, subscription_status, status")
      .single()

    if (newProf) {
      profile = newProf as Profile
    }
  }
  const currentLevel = profile?.level || 1
  const displayName = profile?.display_name || user.email?.split("@")[0] || "طالب"
  const university = profile?.university || ""
  // Strict role check: ONLY if profile.role === "admin" in database
  const isAdmin = profile?.role === "admin"
  const latestPaymentReq = paymentReqRes.data

  return (
    <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 py-6 sm:py-12 space-y-6 sm:space-y-8">
      {/* Welcome & Profile Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 sm:p-6 rounded-2xl bg-card border border-border shadow-xs">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0 w-full sm:w-auto">
          <StudentAvatar
            size="lg"
            className="size-12 sm:size-16 shrink-0"
            userId={user.id}
            userEmail={user.email}
            avatarUrl={profile?.avatar_url}
          />
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-2xl font-black text-foreground leading-snug">
                مرحباً بك، {displayName}
              </h1>
              {isAdmin && (
                <span className="text-[10px] sm:text-[11px] font-bold text-primary bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0">
                  <ShieldCheck className="size-3" />
                  <span>مدير المنصة</span>
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-muted-foreground truncate">
              {university ? `${university} • ` : ""}الفرقة {currentLevel} • رتبة الحساب: {isAdmin ? "مدير" : "طالب"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-stretch sm:justify-end pt-3 sm:pt-0 border-t sm:border-0 border-border/50">
          <div className="flex-1 sm:flex-initial">
            <EditProfileModal
              userId={user.id}
              currentName={displayName}
              currentLevel={currentLevel}
              currentUniversity={university}
              currentAvatarUrl={profile?.avatar_url}
            />
          </div>
          {isAdmin && (
            <Link href="/admin" className="flex-1 sm:flex-initial">
              <Button size="sm" className="w-full sm:w-auto text-xs font-bold gap-1.5 h-8">
                <ShieldCheck className="size-3.5" />
                <span>لوحة الإدارة</span>
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Account Activation & Subscription Section */}
      <StudentSubscriptionWidget
        userId={user.id}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        subscriptionStatus={(profile as any)?.subscription_status || (profile as any)?.status || "unpaid"}
        role={profile?.role || "student"}
        initialPaymentRequest={latestPaymentReq || null}
      />

      {/* Quick Academic Navigation Banner */}
      <div className="p-5 rounded-2xl bg-primary/10 border border-primary/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-extrabold text-sm text-foreground">
            مقررات الفرقة {currentLevel} جاهزة للدراسة
          </h3>
          <p className="text-xs text-muted-foreground">
            تصفح مقررات ومحاضرات الترم الأول والثاني المخصصة لفرقتك الدراسية الآن.
          </p>
        </div>
        <Link href="/courses">
          <Button size="sm" className="gap-2 text-xs font-bold">
            <BookOpen className="size-4" />
            <span>فتح مقررات الفرقة {currentLevel}</span>
            <ArrowLeft className="size-3.5 rtl:rotate-0 rotate-180" />
          </Button>
        </Link>
      </div>

      {/* Overview Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-border bg-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted-foreground">الفرقة المسجل بها</span>
            <GraduationCap className="size-4 text-primary" />
          </div>
          <div className="text-2xl font-black text-foreground">الفرقة {currentLevel}</div>
          <p className="text-[11px] text-muted-foreground">يمكنك تعديلها في أي وقت من زر التعديل بالأعلى</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted-foreground">المقررات النشطة</span>
            <BookOpen className="size-4 text-primary" />
          </div>
          <div className="text-2xl font-black text-foreground">8 مقررات</div>
          <p className="text-[11px] text-muted-foreground">موزعة بين الترم الأول والثاني</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted-foreground">البريد الإلكتروني</span>
            <LayoutDashboard className="size-4 text-primary" />
          </div>
          <div className="text-xs font-bold font-mono text-foreground truncate">{user.email}</div>
          <p className="text-[11px] text-muted-foreground">حساب معتمد ومفعل</p>
        </div>
      </div>
    </div>
  )
}
