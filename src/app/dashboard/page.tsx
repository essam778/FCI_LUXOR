import { redirect } from "next/navigation"
import Link from "next/link"
import { createClient, createAdminClient } from "@/lib/supabase/server"
import { ArrowLeft, BookOpen, CheckSquare, Clock3, GraduationCap, ShieldCheck, TrendingUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EditProfileModal } from "@/components/dashboard/EditProfileModal"
import { StudentAvatar } from "@/components/dashboard/StudentAvatar"
import { StudentSubscriptionWidget } from "@/components/dashboard/StudentSubscriptionWidget"
import { getCoursesList } from "@/lib/queries/courses"
import { fetchStudentLearningSnapshot } from "@/lib/actions/analytics"
import { summarizeDashboardLearning } from "@/lib/dashboardProgress"
import { formatDuration } from "@/lib/quizTracker"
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

  let learningSummary: ReturnType<typeof summarizeDashboardLearning> | null = null
  let learningUnavailable = false
  try {
    const [allCourses, learningSnapshot] = await Promise.all([
      getCoursesList(),
      fetchStudentLearningSnapshot(),
    ])
    learningSummary = summarizeDashboardLearning(
      allCourses.filter((course) => course.level === currentLevel),
      learningSnapshot
    )
  } catch (error) {
    console.error("[DashboardPage learning summary]", error)
    learningUnavailable = true
  }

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

      <section className="rounded-2xl border border-[#2A3C47] bg-[#0D1923] p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-black text-foreground">
              مؤشرات التعلم ومستوى الإتقان
            </h2>
            <p className="text-xs text-muted-foreground">
              متابعة مقررات الفرقة {currentLevel} اعتماداً على نشاطك المسجل.
            </p>
          </div>
          {learningSummary && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#38515B] px-3 py-1.5 text-xs font-bold text-primary">
              <TrendingUp className="size-3.5" />
              {learningSummary.mastery.tierName}
            </span>
          )}
        </div>

        {learningUnavailable ? (
          <p role="alert" className="border-t border-[#263743] pt-4 text-sm text-destructive">
            تعذر تحميل بيانات التقدم الآن. أعد تحميل الصفحة للمحاولة مرة أخرى.
          </p>
        ) : learningSummary ? (
          <>
            <dl className="grid grid-cols-1 sm:grid-cols-3 border-y border-[#263743] divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[#263743]">
              <div className="space-y-2 py-4 sm:pe-5">
                <dt className="flex items-center justify-between gap-2 text-xs font-bold text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <CheckSquare className="size-4 text-primary" />
                    نسبة إنجاز المنهج
                  </span>
                  <span className="font-mono text-foreground">
                    {learningSummary.completionPercentage}%
                  </span>
                </dt>
                <dd>
                  <div
                    role="progressbar"
                    aria-label="نسبة إنجاز المنهج"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={learningSummary.completionPercentage}
                    className="h-2 overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-300"
                      style={{ width: `${learningSummary.completionPercentage}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {learningSummary.completedLectures} من {learningSummary.totalLectures} محاضرات مكتملة
                  </p>
                </dd>
              </div>
              <div className="space-y-2 py-4 sm:px-5">
                <dt className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
                  <Clock3 className="size-4 text-register-blue" />
                  وقت المذاكرة الفعلي
                </dt>
                <dd className="font-mono text-lg font-bold tabular-nums text-foreground">
                  {formatDuration(learningSummary.studySeconds)}
                </dd>
                <p className="text-[11px] text-muted-foreground">
                  مجموع الوقت المسجل في مقررات الفرقة
                </p>
              </div>
              <div className="space-y-2 py-4 sm:ps-5">
                <dt className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
                  <GraduationCap className="size-4 text-register-amber" />
                  مستوى الاستيعاب الأكاديمي
                </dt>
                <dd className="flex items-baseline gap-2">
                  <span className="font-mono text-lg font-bold tabular-nums text-primary">
                    {learningSummary.mastery.percentage}%
                  </span>
                  <span className="text-xs font-bold text-muted-foreground">
                    {learningSummary.mastery.tierName}
                  </span>
                </dd>
                <p className="text-[11px] text-muted-foreground">
                  محسوب بناءً على الكويزات والانتظام
                </p>
              </div>
            </dl>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-foreground">متابعة المقررات</h3>
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {learningSummary.courses.length} مقررات
                </span>
              </div>
              {learningSummary.courses.length === 0 ? (
                <p className="border-t border-[#263743] py-4 text-sm text-muted-foreground">
                  لا توجد مقررات منشورة لهذا المستوى حالياً.
                </p>
              ) : (
                <ul className="divide-y divide-[#263743]">
                  {learningSummary.courses.map((item) => (
                    <li key={item.course.id}>
                      <Link
                        href={`/courses/${item.course.slug || item.course.id}`}
                        className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(180px,0.8fr)_auto] items-center gap-3 py-3.5 transition-colors hover:bg-[#13222D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span dir="ltr" className="font-mono text-[11px] font-bold text-primary">
                              {item.course.code}
                            </span>
                            <span className="truncate text-sm font-bold text-foreground">
                              {item.course.title}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            {item.course.semester === 1 ? "الترم الأول" : "الترم الثاني"}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <div
                            role="progressbar"
                            aria-label={`إنجاز ${item.course.title}`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={item.completionPercentage}
                            className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
                          >
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${item.completionPercentage}%` }}
                            />
                          </div>
                          <span className="w-10 text-end font-mono text-xs font-bold text-foreground tabular-nums">
                            {item.completionPercentage}%
                          </span>
                        </div>
                        <span className="text-[11px] text-muted-foreground sm:text-end">
                          {item.completedLectures}/{item.totalLectures} محاضرات
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : null}
      </section>
    </div>
  )
}
