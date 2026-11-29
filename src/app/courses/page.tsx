import * as React from "react"
import type { Metadata } from "next"
import { createClient, createAdminClient } from "@/lib/supabase/server"
import { getCoursesList } from "@/lib/queries/courses"
import { CoursesExplorer } from "@/components/course/CoursesExplorer"
import { isFreeTrialCourse, maskCourseForTeaser } from "@/lib/subscriptionUtils"

export const metadata: Metadata = {
  title: "المقررات والمناهج الدراسية | منصة حاسبات",
  description: "استعرض مقررات كليات الحاسبات والمعلومات مقسمة حسب الفرق الدراسية والفصول مع تفاصيل المحاضرات والموضوعات.",
}

export const dynamic = "force-dynamic"
export const revalidate = 0

export default async function CoursesPage() {
  let userLevel: number = 1
  let displayName: string | null = null
  let userRole: string = "guest"
  let subscriptionStatus: string = "unpaid"

  // Parallel asynchronous execution: Load courses and user session concurrently
  const coursesPromise = getCoursesList()

  const authProfilePromise = (async () => {
    try {
      const supabase = await createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (user) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const client: any = createAdminClient() || supabase
        const { data } = await client
          .from("profiles")
          .select("level, display_name, role, subscription_status")
          .eq("id", user.id)
          .single()

        const profile = data as {
          level?: number | null
          display_name?: string | null
          role?: string | null
          subscription_status?: string | null
        } | null

        return { user, profile }
      }
      return null
    } catch {
      return null
    }
  })()

  const [initialCourses, authData] = await Promise.all([coursesPromise, authProfilePromise])

  if (authData?.profile) {
    if (authData.profile.level) {
      userLevel = authData.profile.level
    }
    displayName = authData.profile.display_name || authData.user?.email?.split("@")[0] || null
    userRole = authData.profile.role || "student"
    subscriptionStatus = authData.profile.subscription_status || "unpaid"
  }

  const hasFullAccess =
    userRole === "admin" ||
    userRole === "editor" ||
    subscriptionStatus === "active" ||
    subscriptionStatus === "lifetime"
  const safeCourses = hasFullAccess
    ? initialCourses
    : initialCourses.map((course) =>
        isFreeTrialCourse(course) ? course : maskCourseForTeaser(course)
      )

  return (
    <div className="w-full max-w-6xl mx-auto px-3 sm:px-6 py-6 sm:py-12">
      <React.Suspense
        fallback={
          <div className="py-20 text-center text-xs text-muted-foreground space-y-2">
            <div className="size-6 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
            <p>جاري تحميل المقررات والمحاضرات...</p>
          </div>
        }
      >
        <CoursesExplorer
          userLevel={userLevel}
          userDisplayName={displayName}
          userRole={userRole}
          subscriptionStatus={subscriptionStatus}
          initialCourses={safeCourses}
        />
      </React.Suspense>
    </div>
  )
}
