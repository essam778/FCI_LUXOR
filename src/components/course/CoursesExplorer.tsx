"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
  BookOpen,
  Search,
  ArrowRight,
  Monitor,
  Code2,
  Cpu,
  Atom,
  Calculator,
  Languages,
  Inbox,
  Lock,
  Zap,
  ShieldCheck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  ACADEMIC_YEARS,
  countCourseQuestions,
  type Course,
} from "@/data/coursesData"
import { isFreeTrialCourse } from "@/lib/subscriptionUtils"
import { parseCourseTitle } from "@/lib/utils"

interface CoursesExplorerProps {
  userLevel?: number | null
  userDisplayName?: string | null
  userRole?: string | null
  subscriptionStatus?: string | null
  initialCourses?: Course[]
}

function getCourseIcon(code: string) {
  const c = code.toUpperCase()
  if (c.includes("CS") || c.includes("PROG") || c.includes("102")) return Code2
  if (c.includes("IT") || c.includes("NET") || c.includes("101")) return Monitor
  if (c.includes("MATH") || c.includes("103") || c.includes("104")) return Calculator
  if (c.includes("PHYS") || c.includes("ELEC") || c.includes("105") || c.includes("106")) return Atom
  if (c.includes("HUM") || c.includes("LANG") || c.includes("ENG")) return Languages
  if (c.includes("AI") || c.includes("DATA") || c.includes("ALGO")) return Cpu
  return BookOpen
}

export function CoursesExplorer({
  userLevel = 1,
  userRole = "student",
  subscriptionStatus = "unpaid",
  initialCourses,
}: CoursesExplorerProps) {
  // Academic year is determined by userLevel
  const selectedYear = userLevel && userLevel >= 1 && userLevel <= 4 ? userLevel : 1
  const [searchQuery, setSearchQuery] = React.useState<string>("")

  const router = useRouter()
  const searchParams = useSearchParams()

  const semParam = searchParams.get("semester")
  const initialSemester: 1 | 2 = semParam === "2" ? 2 : 1
  const initialView = semParam === "1" || semParam === "2" ? "semester_details" : "semesters_boxes"

  // Navigation View: "semesters_boxes" (showing Sem 1 & Sem 2 boxes) or "semester_details" (inside a semester)
  const [currentView, setCurrentView] = React.useState<"semesters_boxes" | "semester_details">(initialView)
  const [activeSemester, setActiveSemester] = React.useState<1 | 2>(initialSemester)

  // Courses list strictly from database props
  const [allCourses, setAllCourses] = React.useState<Course[]>(initialCourses || [])

  // Deep linking: If ?lecture=... is present in URL, redirect directly to that course!
  React.useEffect(() => {
    const lectureParam = searchParams.get("lecture")
    if (lectureParam && allCourses.length > 0) {
      const foundCourse = allCourses.find((c) =>
        c.lectures.some((l) => l.id === lectureParam || l.id.toLowerCase() === lectureParam.toLowerCase())
      )
      if (foundCourse) {
        router.push(`/courses/${foundCourse.slug || foundCourse.id}?lecture=${lectureParam}`)
      } else {
        router.push(`/courses/electronics-fundamentals?lecture=${lectureParam}`)
      }
    }
  }, [searchParams, allCourses, router])

  // Sync with ?semester=1 or ?semester=2 and browser back/forward buttons
  React.useEffect(() => {
    const currentSem = searchParams.get("semester")
    if (currentSem === "1" || currentSem === "2") {
      setActiveSemester(Number(currentSem) as 1 | 2)
      setCurrentView("semester_details")
    } else {
      setCurrentView("semesters_boxes")
    }
  }, [searchParams])

  React.useEffect(() => {
    if (initialCourses) {
      setAllCourses(initialCourses)
    }
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("fci_admin_courses")
        localStorage.removeItem("fci_admin_courses_v2")
        localStorage.removeItem("fci_admin_courses_v3")
      } catch {
        // ignore
      }
    }
  }, [initialCourses])

  const currentYearObj =
    ACADEMIC_YEARS.find((y) => y.level === selectedYear) || ACADEMIC_YEARS[0]

  // Filter courses for currently selected academic year
  const yearCourses = allCourses.filter((c) => c.level === selectedYear)
  const term1Courses = yearCourses.filter((c) => c.semester === 1)
  const term2Courses = yearCourses.filter((c) => c.semester === 2)

  // Courses displayed when inside a specific semester
  const displayedCourses = activeSemester === 1 ? term1Courses : term2Courses

  // Global search across all courses
  const searchResults = React.useMemo(() => {
    if (!searchQuery.trim()) return []
    const q = searchQuery.toLowerCase().trim()
    return allCourses.filter((course) => {
      const matchTitle = course.title.toLowerCase().includes(q)
      const matchCode = course.code.toLowerCase().includes(q)
      const matchDesc = course.description?.toLowerCase().includes(q)
      const matchLectures = course.lectures.some((lec) =>
        lec.title.toLowerCase().includes(q) ||
        lec.summary?.toLowerCase().includes(q) ||
        lec.topics.some((top) => top.title.toLowerCase().includes(q))
      )
      return matchTitle || matchCode || matchDesc || matchLectures
    })
  }, [allCourses, searchQuery])

  // Render a course-register card linking directly to the dedicated course page
  const renderCourseItem = (course: Course) => {
    const CourseIcon = getCourseIcon(course.code)
    const totalQuestions = countCourseQuestions(course.lectures)
    const totalLecs = course.lectures.length
    const totalVids = course.lectures.reduce(
      (acc, l) => acc + (l.videos?.length || (l.videoUrl ? 1 : 0)),
      0
    )
    const totalPdfs = course.lectures.reduce(
      (acc, l) => acc + (l.pdfs?.length || (l.pdfUrl ? 1 : 0)),
      0
    )
    const parsed = parseCourseTitle(course.title)

    const semText = course.semester === 1 ? "الترم الأول" : "الترم الثاني"

    const isFree = isFreeTrialCourse(course)
    const isSubscribed =
      userRole === "admin" ||
      userRole === "editor" ||
      subscriptionStatus === "active" ||
      subscriptionStatus === "lifetime"

    return (
      <Link
        key={course.id}
        href={`/courses/${course.slug || course.id}`}
        className="group grid grid-cols-[76px_minmax(0,1fr)] sm:grid-cols-[104px_minmax(0,1fr)_auto] items-center gap-3 sm:gap-4 rounded-xl border border-border bg-card p-3 sm:p-4 text-start transition-colors hover:border-primary/60 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-border bg-muted text-primary flex items-center justify-center shrink-0">
          {course.imageUrl ? (
            <Image
              src={course.imageUrl}
              alt={`${parsed.ar} - صورة المقرر`}
              fill
              sizes="(max-width: 640px) 76px, 104px"
              className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <CourseIcon className="size-7 stroke-[1.8]" />
          )}
        </div>

        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-sm sm:text-base font-bold text-foreground group-hover:text-primary transition-colors leading-snug">
              {parsed.ar}
            </h3>
            <span className="text-[10px] text-muted-foreground">{semText}</span>
          </div>
          {parsed.en && (
            <p dir="ltr" className="text-xs font-mono text-muted-foreground text-start truncate">
              {parsed.en}
            </p>
          )}
          <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-1">
            {course.description}
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[10px] text-muted-foreground">
            <span><strong className="font-mono text-foreground">{totalLecs}</strong> محاضرات</span>
            <span><strong className="font-mono text-foreground">{totalQuestions}</strong> أسئلة</span>
            <span><strong className="font-mono text-foreground">{totalVids}</strong> فيديوهات</span>
            <span><strong className="font-mono text-foreground">{totalPdfs}</strong> ملفات</span>
          </div>
        </div>

        <div className="col-span-2 sm:col-span-1 flex items-center justify-between sm:justify-end gap-3 sm:min-w-44 sm:ps-2">
          {isSubscribed ? (
            <span className="text-[10px] font-bold text-primary">معتمد ومتاح</span>
          ) : isFree ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-primary">
              <Zap className="size-3" />
              متاح مجاناً للتجربة
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-register-amber">
              <Lock className="size-3" />
              يتطلب تفعيل (30 ج.م)
            </span>
          )}
          <ArrowRight className="size-4 text-muted-foreground rtl:rotate-0 rotate-180 group-hover:text-primary transition-colors" />
        </div>
      </Link>
    )
  }

  return (
    <div className="space-y-8 text-center sm:text-start" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-6 border-b border-border/60">
        <div className="space-y-1 text-start">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
            المقررات والمناهج الدراسية
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            تصفح مقررات {currentYearObj.name} واختر المادة للبدء في دراسة المحاضرات ومشاهدة الشروحات.
          </p>
        </div>
      </div>

      {/* Subscription & Paywall Info Banner */}
      {!(userRole === "admin" || userRole === "editor" || subscriptionStatus === "active" || subscriptionStatus === "lifetime") && (
        <div className="p-4 sm:p-5 rounded-2xl bg-card border border-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-start">
          <div className="flex items-center gap-3.5">
            <div className="size-11 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <ShieldCheck className="size-5" />
            </div>
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-xs sm:text-sm font-black text-foreground">
                  تفعيل كافة المقررات بـ 30 جنيه مصري فقط
                </h4>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-success/10 text-success border border-success/30">
                  مقرر الإلكترونيات متاح مجاناً للتجربة
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-muted-foreground leading-relaxed">
                التحويل متاح عبر فودافون كاش أو انستا باي على الرقم:{" "}
                <strong className="text-foreground font-mono" dir="ltr">01006655209</strong>. ادخل على أي مقرر لإرسال إثبات التحويل وتفعيل الحساب.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            <Link
              href="/courses/electronics-fundamentals"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-500 text-xs font-bold transition-colors"
            >
              <Zap className="size-3.5" />
              <span>تجربة الإلكترونيات</span>
            </Link>
          </div>
        </div>
      )}

      {/* Global Search Bar */}
      <div className="relative max-w-xl">
        <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <Input
          type="search"
          placeholder="ابحث عن مادة، كود (CS101)، محاضرة، أو موضوع محدد..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="ps-10 bg-card border-border h-10 rounded-xl text-xs sm:text-sm"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
          >
            مسح
          </button>
        )}
      </div>

      {/* VIEW 1: SEARCH ACTIVE */}
      {searchQuery.trim() !== "" ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">
              نتائج البحث عن &quot;{searchQuery}&quot; ({searchResults.length} مادة)
            </h2>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSearchQuery("")}
              className="text-xs text-muted-foreground cursor-pointer"
            >
              إلغاء البحث
            </Button>
          </div>

          {searchResults.length === 0 ? (
            <div className="text-center py-16 px-6 rounded-3xl border border-dashed border-border bg-card/50 space-y-3">
              <Search className="size-10 text-muted-foreground mx-auto" />
              <h3 className="text-base font-bold text-foreground">لم يتم العثور على نتائج مطابقة</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                جرب البحث بكلمات أخرى أو تصفح المواد مباشرة من خلال الفصول الدراسية.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {searchResults.map((course) => renderCourseItem(course))}
            </div>
          )}
        </div>
      ) : currentView === "semesters_boxes" ? (
        /* VIEW 2: TWO MAIN SEMESTERS BOXES */
        <div className="space-y-6">
          <div className="text-start">
            <h2 className="text-lg sm:text-xl font-extrabold text-foreground">
              الفصول الدراسية — {currentYearObj.name}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Box 1: Semester 1 */}
            <Link
              href="/courses?semester=1"
              className="group rounded-2xl border border-border bg-card p-5 sm:p-6 hover:border-primary/50 transition-colors cursor-pointer text-start space-y-4 block"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold text-muted-foreground">
                  Semester 1
                </span>
                <span className="text-xs font-bold text-primary bg-primary/10 border border-primary/20 px-2.5 py-0.5 rounded-full">
                  {term1Courses.length} مواد
                </span>
              </div>

              <div className="space-y-1">
                <h3 className="text-xl sm:text-2xl font-black text-foreground group-hover:text-primary transition-colors">
                  الفصل الدراسي الأول
                </h3>
                <p className="text-xs text-muted-foreground">
                  استعرض مقررات ومحاضرات الترم الأول
                </p>
              </div>

              {/* Quick Subject Tags */}
              {term1Courses.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {term1Courses.slice(0, 7).map((c) => (
                    <span
                      key={c.id}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-muted/60 text-foreground border border-border/50"
                    >
                      {c.title.split("(")[0].trim()}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="my-2 py-6 px-4 rounded-xl bg-muted/30 border border-dashed border-border/80 text-center space-y-1.5">
                  <p className="text-base font-bold text-foreground">لم تتم إضافة مواد بعد</p>
                  <p className="text-xs text-muted-foreground">المقررات قيد التجهيز</p>
                </div>
              )}

              <div className="pt-3 border-t border-border/60 flex items-center justify-between text-xs font-bold text-primary">
                <span>{term1Courses.length > 0 ? "دخول مواد الترم الأول" : "استعراض الفصل"}</span>
                <ArrowRight className="size-4 rtl:rotate-0 rotate-180 group-hover:-translate-x-1 transition-transform" />
              </div>
            </Link>

            {/* Box 2: Semester 2 */}
            <Link
              href="/courses?semester=2"
              className="group rounded-2xl border border-border bg-card p-5 sm:p-6 hover:border-primary/50 transition-colors cursor-pointer text-start space-y-4 block"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold text-muted-foreground">
                  Semester 2
                </span>
                <span className="text-xs font-bold text-primary bg-primary/10 border border-primary/20 px-2.5 py-0.5 rounded-full">
                  {term2Courses.length} مواد
                </span>
              </div>

              <div className="space-y-1">
                <h3 className="text-xl sm:text-2xl font-black text-foreground group-hover:text-primary transition-colors">
                  الفصل الدراسي الثاني
                </h3>
                <p className="text-xs text-muted-foreground">
                  استعرض مقررات ومحاضرات الترم الثاني
                </p>
              </div>

              {/* Quick Subject Tags */}
              {term2Courses.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {term2Courses.map((c) => (
                    <span
                      key={c.id}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-muted/60 text-foreground border border-border/50"
                    >
                      {c.title.split("(")[0].trim()}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="my-2 py-6 px-4 rounded-xl bg-muted/30 border border-dashed border-border/80 text-center space-y-1.5">
                  <p className="text-base font-bold text-foreground">لم تتم إضافة مواد بعد</p>
                  <p className="text-xs text-muted-foreground">المقررات قيد التجهيز والاعتماد الأكاديمي</p>
                </div>
              )}

              <div className="pt-3 border-t border-border/60 flex items-center justify-between text-xs font-bold text-primary">
                <span>{term2Courses.length > 0 ? "دخول مواد الترم الثاني" : "استعراض الفصل"}</span>
                <ArrowRight className="size-4 rtl:rotate-0 rotate-180 group-hover:-translate-x-1 transition-transform" />
              </div>
            </Link>
          </div>
        </div>
      ) : (
        /* VIEW 3: INSIDE SEMESTER VIEW (Cards linking directly to course pages) */
        <div className="space-y-6">
          {/* Top Switcher & Back Navigation */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border/60">
            <Link
              href="/courses"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-muted hover:bg-muted/80 text-foreground border border-border/80 transition-all cursor-pointer w-fit"
            >
              <ArrowRight className="size-4 rtl:rotate-0 rotate-180" />
              <span>العودة لاختيار الفصل الدراسي</span>
            </Link>

            {/* Direct Semester Switcher Tabs */}
            <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-muted/60 border border-border/60">
              <Link
                href="/courses?semester=1"
                className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  activeSemester === 1
                    ? "bg-primary text-primary-foreground shadow-md"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                الفصل الدراسي الأول ({term1Courses.length})
              </Link>
              <Link
                href="/courses?semester=2"
                className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  activeSemester === 2
                    ? "bg-primary text-primary-foreground shadow-md"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                الفصل الدراسي الثاني ({term2Courses.length})
              </Link>
            </div>
          </div>

          {/* Heading for this Semester */}
          <div className="text-start">
            <h2 className="text-base sm:text-xl font-extrabold text-foreground flex flex-wrap items-center gap-2">
              <span>مواد {activeSemester === 1 ? "الفصل الدراسي الأول" : "الفصل الدراسي الثاني"}</span>
              {displayedCourses.length > 0 && (
                <span className="inline-flex items-center text-xs sm:text-sm font-bold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 whitespace-nowrap">
                  ({displayedCourses.length} مواد)
                </span>
              )}
            </h2>
          </div>

          {/* Empty State */}
          {displayedCourses.length === 0 ? (
            <div className="text-center py-20 px-6 rounded-3xl border border-dashed border-border/80 bg-card/60 space-y-5 max-w-2xl mx-auto my-8 animate-in fade-in-50 duration-200">
              <div className="size-20 rounded-2xl bg-muted/60 text-muted-foreground flex items-center justify-center mx-auto border border-border">
                <Inbox className="size-10 text-muted-foreground/80" />
              </div>
              <div className="space-y-2">
                <h3 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
                  لم تتم إضافة مواد بعد
                </h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
                  المقررات الدراسية لهذا الفصل ({currentYearObj.name} -{" "}
                  {activeSemester === 1 ? "الترم الأول" : "الترم الثاني"}) قيد التجهيز والاعتماد الأكاديمي.
                </p>
              </div>
              <div className="pt-2">
                <Button
                  variant="outline"
                  onClick={() => setCurrentView("semesters_boxes")}
                  className="text-xs font-bold gap-2 cursor-pointer"
                >
                  <ArrowRight className="size-4" />
                  <span>العودة لاختيار فصل دراسي آخر</span>
                </Button>
              </div>
            </div>
          ) : (
            /* Grid of Course Cards (Each Card links directly to /courses/[courseSlug]) */
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {displayedCourses.map((course) => renderCourseItem(course))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
